"""Walk-forward backtest (spec 7).

For each month: train on the 18 months before it (with a 72h gap), then
make calls on that month only. Every number in the report comes from months
the model had never seen. Trades follow the paper trading rules exactly
(trading.simulate_trade), including the loss-limit pause.
"""

from __future__ import annotations

import json
import time

import numpy as np
import pandas as pd

from kairos import config
from kairos.data.context import load_fng
from kairos.data.history import INTERVAL_HOURS, load_1h, resample
from kairos.features import CONTEXT_FEATURES, compute_features, feature_names, market_mood
from kairos.labels import triple_barrier
from kairos.model import split_train_window, train
from kairos.performance import (btc_mood, bucket_label, equity_curve, hit_rates_by_bucket,
                                max_drawdown, patterns, setup_type, trade_metrics)
from kairos.report import confidence, decide_call, trade_levels
from kairos.trading import pause_until, simulate_trade


def log(msg: str) -> None:
    print(f"[{time.strftime('%H:%M:%S')}] {msg}", flush=True)


# ---------------------------------------------------------------- data

def build_dataset(symbols: list[str], interval: str, start: str = config.HISTORY_START,
                  offsets: tuple[int, ...] = (0,), context: bool | None = None):
    """Features + labels for every coin, indexed by (time, symbol).

    offsets: which candle start hours to build. (0,) = normal 4h candles
    (00:00, 04:00, ...). (0, 1, 2, 3) = rolling 4h candles that end at every hour.
    candles_iv is returned as {offset: {symbol: candles}}.
    context: also build the whole-market mood and Fear & Greed (extra downloads).
    None = only if the model's features use them.
    """
    if context is None:
        context = bool(set(feature_names(interval)) & set(CONTEXT_FEATURES))
    need = list(dict.fromkeys(symbols + ["BTCUSDT"]))  # BTC is always needed for context
    basket = [s for s in config.MARKET_BASKET if s not in need] if context else []
    candles_1h = {}
    for s in need + basket:
        log(f"loading {s} history")
        candles_1h[s] = load_1h(s, start)
    candles_iv = {k: {s: resample(df, interval, k) for s, df in candles_1h.items()} for k in offsets}
    market = {k: market_mood({s: candles_iv[k][s] for s in config.MARKET_BASKET if s in candles_iv[k]}, interval)
              for k in offsets} if context else {}
    fng = load_fng() if context else None
    horizon_bars = config.HORIZON_HOURS_BY_INTERVAL[interval] // INTERVAL_HOURS[interval]

    frames = []
    for k in offsets:
        civ = candles_iv[k]
        for s in symbols:
            log(f"features {s} offset {k}h ({len(civ[s])} candles)")
            f = compute_features(civ[s], interval, s, civ["BTCUSDT"], market.get(k), fng)
            f["label"] = triple_barrier(f["high"].to_numpy(), f["low"].to_numpy(), f["close"].to_numpy(),
                                        f["atr"].to_numpy(), horizon_bars, config.BARRIER_ATR_MULT)
            f["symbol"] = s
            frames.append(f)
    data = pd.concat(frames)
    data.index.name = "time"
    data = data.set_index("symbol", append=True).sort_index()
    return data, candles_1h, candles_iv


# ---------------------------------------------------------------- walk-forward

def walk_forward(data: pd.DataFrame, features: list[str], first_test: str | None = None,
                 last_test: str | None = None) -> pd.DataFrame:
    """Out-of-sample probabilities for every candle in the test months."""
    times = data.index.get_level_values("time")
    trainable = data[data["label"].notna() & data["atr"].notna()]
    first = pd.Period(times.min().tz_localize(None), "M") + config.TRAIN_MONTHS + 1
    if first_test:
        first = max(first, pd.Period(first_test, "M"))
    last = pd.Period(pd.Timestamp.now(), "M") - 1   # last complete month
    if last_test:
        last = min(last, pd.Period(last_test, "M"))

    out = []
    for m in pd.period_range(first, last, freq="M"):
        m_start = m.start_time.tz_localize("UTC")
        m_end = (m + 1).start_time.tz_localize("UTC")
        fit_df, calib_df = split_train_window(trainable, m_start)
        test = data[(times >= m_start) & (times < m_end)]
        if len(fit_df) < 5000 or len(calib_df) < 1000 or test.empty:
            continue
        model = train(fit_df, calib_df, features)
        proba = model.predict_proba(test)
        out.append(pd.DataFrame({"p_down": proba[:, 0], "p_none": proba[:, 1], "p_up": proba[:, 2]},
                                index=test.index))
        log(f"month {m}: trained on {len(fit_df)} rows, calibrated on {len(calib_df)}, tested {len(test)}")
    return pd.concat(out).sort_index() if out else pd.DataFrame()


# ---------------------------------------------------------------- trading simulation

def simulate(data: pd.DataFrame, preds: pd.DataFrame, candles_1h: dict, candles_iv: dict,
             interval: str, risk_pct: float = config.RISK_PCT,
             cadence: int = config.CADENCE_HOURS) -> tuple[list[dict], list[dict]]:
    """Turn probabilities into calls and trades, in time order."""
    bar = pd.Timedelta(hours=INTERVAL_HOURS[interval])
    df = data.join(preds, how="inner")
    decision_time = df.index.get_level_values("time") + bar
    # Calls only every 4h, like analyze.yml (cadence=1: every hour, rolling test)
    df = df[(decision_time.hour % cadence) == 0]
    df["call"] = [decide_call(u, d) for u, d in zip(df["p_up"], df["p_down"])]
    df = df[df["quote_volume_24h"] >= config.MIN_QUOTE_VOLUME_USD]

    # DUMP warnings: success if price fell 1R before rising 1R (that is the DOWN label)
    dumps = []
    for (t, s), r in df[df["call"] == "DUMP"].iterrows():
        if not np.isnan(r["label"]):
            dumps.append({"time": t, "symbol": s, "success": bool(r["label"] == -1),
                          "confidence": r["p_down"]})

    trades: list[dict] = []
    open_trades: list[dict] = []
    closed: list[dict] = []
    skipped = {"paused": 0, "open_trade": 0, "no_cash": 0}
    for (t, s), r in df[df["call"] == "PUMP"].iterrows():
        now = t + bar
        # Settle trades that closed before this call
        still_open = []
        for tr in open_trades:
            (closed if tr["closed_at"] <= now else still_open).append(tr)
        open_trades = still_open
        closed.sort(key=lambda x: x["closed_at"])
        until = pause_until([(c["closed_at"], c["r_multiple"]) for c in closed])
        if until is not None and now < until:
            skipped["paused"] += 1
            continue
        if any(o["symbol"] == s for o in open_trades):
            skipped["open_trade"] += 1
            continue

        iv = candles_iv[t.hour % INTERVAL_HOURS[interval]][s]  # the candle series this call came from
        pos = iv.index.get_loc(t)
        window = iv.iloc[max(0, pos - config.SWING_LOOKBACK - 5): pos + 1]
        lv = trade_levels(window, float(r["atr"]))
        stop_dist = (lv["entry"] - lv["stop"]) / lv["entry"]
        size = min(risk_pct / stop_dist, config.MAX_POSITION_PCT)
        available = config.MAX_POSITION_PCT - sum(o["size_frac"] for o in open_trades)
        size = min(size, available)
        if size < 0.01:
            skipped["no_cash"] += 1
            continue

        res = simulate_trade(now, lv["entry"], lv["stop"], lv["tps"], candles_1h[s])
        if res.status != "closed":
            continue  # data ended before the trade finished
        conf = confidence("PUMP", r["p_up"], r["p_down"])
        tr = {
            "symbol": s, "signal_time": t, "opened_at": now, "closed_at": res.closed_at,
            "confidence": conf, "p_up": r["p_up"], "p_down": r["p_down"],
            "entry": lv["entry"], "stop": lv["stop"], "tps": lv["tps"],
            "r_multiple": res.r_multiple, "pnl_pct": res.pnl_pct, "size_frac": size,
            "exit_reason": res.exit_reason, "tp_hits": res.tp_hits,
            "btc_mood": btc_mood(r["btc_ret_24h"], r["btc_above_ema200"]),
            "setup": setup_type(r["close"], r["prev_high_20"], r["dist_support"]),
        }
        trades.append(tr)
        open_trades.append(tr)
    log(f"PUMP calls skipped: {skipped}")
    return trades, dumps


# ---------------------------------------------------------------- report

def calibration_table(data: pd.DataFrame, preds: pd.DataFrame, interval: str,
                      cadence: int = config.CADENCE_HOURS) -> list[dict]:
    """Does 'p_up = 60%' really go up about 60% of the time?"""
    bar = pd.Timedelta(hours=INTERVAL_HOURS[interval])
    df = data[["label"]].join(preds, how="inner").dropna(subset=["label"])
    dt = df.index.get_level_values("time") + bar
    df = df[(dt.hour % cadence) == 0]
    edges = [0, 0.3, 0.4, 0.5, 0.55, 0.6, 0.65, 0.7, 1.01]
    rows = []
    for lo, hi in zip(edges[:-1], edges[1:]):
        sel = df[(df["p_up"] >= lo) & (df["p_up"] < hi)]
        if len(sel):
            rows.append({"bucket": f"{lo:.2f}-{min(hi, 1):.2f}", "n": int(len(sel)),
                         "predicted": float(sel["p_up"].mean()),
                         "actual_up": float((sel["label"] == 1).mean())})
    return rows


def buy_and_hold(candles_1h: dict, symbols: list[str], start: pd.Timestamp, end: pd.Timestamp) -> dict:
    """Equal money in each coin at the start, never sold."""
    rel = []
    per_coin = {}
    for s in symbols:
        c = candles_1h[s]["close"]
        c = c[(c.index >= start) & (c.index < end)]
        if len(c) < 2:
            continue
        per_coin[s] = float(c.iloc[-1] / c.iloc[0] - 1)
        rel.append(c / c.iloc[0])
    port = pd.concat(rel, axis=1).ffill().mean(axis=1)
    return {"total_return": float(port.iloc[-1] - 1), "max_drawdown": max_drawdown(port.tolist()),
            "per_coin": per_coin}


def summarize(trades, dumps, data, preds, candles_1h, symbols, interval,
              cadence: int = config.CADENCE_HOURS) -> dict:
    times = preds.index.get_level_values("time")
    start, end = times.min(), times.max() + pd.Timedelta(hours=INTERVAL_HOURS[interval])
    m = trade_metrics(trades)
    bh = buy_and_hold(candles_1h, symbols, start, end)
    per_coin = {s: trade_metrics([t for t in trades if t["symbol"] == s]) for s in symbols}
    by_bucket = {}
    for t in trades:
        by_bucket.setdefault(bucket_label(t["confidence"]) or "other", []).append(t)
    edge_ok = (m.get("trades", 0) >= config.MIN_TRADES_FOR_CONCLUSIONS
               and m.get("expectancy_r", 0) > 0
               and m.get("total_return", -1) > bh["total_return"])
    return {
        "interval": interval,
        "symbols": symbols,
        "period": {"start": start.isoformat(), "end": end.isoformat()},
        "costs": {"fee_rate": config.FEE_RATE, "slippage": config.SLIPPAGE},
        "metrics": m,
        "per_coin": per_coin,
        "by_confidence": {b: trade_metrics(ts) for b, ts in sorted(by_bucket.items())},
        "hit_rates_by_bucket": hit_rates_by_bucket(trades),
        "dump": {"warnings": len(dumps),
                 "accuracy": (sum(d["success"] for d in dumps) / len(dumps)) if dumps else None},
        "calibration": calibration_table(data, preds, interval, cadence),
        "cadence_hours": cadence,
        "buy_and_hold": bh,
        "patterns": patterns(trades),
        "edge_status": "proven" if edge_ok else "not_proven",
    }


def to_markdown(r: dict) -> str:
    m, bh = r["metrics"], r["buy_and_hold"]

    def pct(x):
        return "n/a" if x is None else f"{x * 100:.1f}%"

    def num(x, d=2):
        return "n/a" if x is None else f"{x:.{d}f}"

    lines = [
        f"# Backtest {r['interval']}{' rolling, a call every hour' if r.get('rolling') else ''} "
        f"({', '.join(s.replace('USDT', '') for s in r['symbols'])})",
        f"Out-of-sample period: {r['period']['start'][:10]} to {r['period']['end'][:10]}. "
        f"Fee {r['costs']['fee_rate'] * 100:.2f}% per side, slippage {r['costs']['slippage'] * 100:.2f}% per fill.",
        "",
        f"**Edge status: {'proven' if r['edge_status'] == 'proven' else 'No proven edge yet'}**",
        "",
        "| Metric | Value |", "|---|---|",
        f"| Trades | {m.get('trades', 0)} |",
    ]
    if m.get("trades"):
        ci = m.get("expectancy_ci")
        lines += [
            f"| Win rate | {pct(m['win_rate'])} |",
            f"| Average win / loss | {num(m['avg_win_r'])}R / {num(m['avg_loss_r'])}R |",
            f"| Expectancy | {num(m['expectancy_r'], 3)}R per trade |",
            f"| Expectancy range (5-95%) | {num(ci[0], 3) if ci else 'n/a'}R to {num(ci[1], 3) if ci else 'n/a'}R |",
            f"| Profit factor | {num(m['profit_factor'])} |",
            f"| Total return (1% risk) | {pct(m['total_return'])} |",
            f"| Max drawdown | {pct(m['max_drawdown'])} |",
            f"| Longest losing streak | {m['longest_losing_streak']} |",
            f"| TP1..TP5 hit rate | {' / '.join(pct(x) for x in m['tp_hit_rates'])} |",
            f"| Average position size | {pct(m['avg_size_pct'])} of balance |",
        ]
    d = r["dump"]
    lines += [
        f"| DUMP warnings (accuracy) | {d['warnings']} ({pct(d['accuracy'])}) |",
        f"| Buy and hold, same coins | {pct(bh['total_return'])} (max drawdown {pct(bh['max_drawdown'])}) |",
        "", "## Per coin", "", "| Coin | Trades | Win rate | Expectancy | Return | Buy and hold |", "|---|---|---|---|---|---|",
    ]
    for s, pm in r["per_coin"].items():
        if pm.get("trades"):
            lines.append(f"| {s} | {pm['trades']} | {pct(pm['win_rate'])} | {num(pm['expectancy_r'], 3)}R | "
                         f"{pct(pm['total_return'])} | {pct(bh['per_coin'].get(s))} |")
        else:
            lines.append(f"| {s} | 0 | | | | {pct(bh['per_coin'].get(s))} |")
    lines += ["", "## Calibration (all 4h decision points)", "",
              "| p_up bucket | Count | Predicted | Actual up |", "|---|---|---|---|"]
    for c in r["calibration"]:
        lines.append(f"| {c['bucket']} | {c['n']} | {pct(c['predicted'])} | {pct(c['actual_up'])} |")
    lines += ["", "## PUMP trades by confidence", "", "| Bucket | Trades | Win rate | Expectancy |", "|---|---|---|---|"]
    for b, bm in r["by_confidence"].items():
        lines.append(f"| {b} | {bm['trades']} | {pct(bm['win_rate'])} | {num(bm['expectancy_r'], 3)}R |")
    return "\n".join(lines) + "\n"


def evaluate(symbols: list[str] | None = None, interval: str = config.BASE_INTERVAL,
             start: str = config.HISTORY_START, first_test: str | None = None,
             last_test: str | None = None, rolling: bool = False):
    """Full walk-forward evaluation. Returns (result, dataset) so retrain can reuse the data.

    rolling=True: the "hourly Kairos" test. 4h candles are built for every start
    hour, the model learns from all of them, and a call is made every hour.
    """
    symbols = symbols or config.WATCHLIST
    t0 = time.time()
    offsets = tuple(range(INTERVAL_HOURS[interval])) if rolling else (0,)
    cadence = 1 if rolling else config.CADENCE_HOURS
    data, candles_1h, candles_iv = build_dataset(symbols, interval, start, offsets)
    features = feature_names(interval)
    preds = walk_forward(data, features, first_test, last_test)
    if preds.empty:
        raise RuntimeError("not enough history for a walk-forward test")
    trades, dumps = simulate(data, preds, candles_1h, candles_iv, interval, cadence=cadence)
    result = summarize(trades, dumps, data, preds, candles_1h, symbols, interval, cadence)
    result["rolling"] = rolling
    result["equity_curve"] = equity_curve(trades)
    result["calibration_method"] = config.CALIBRATION
    result["runtime_s"] = round(time.time() - t0, 1)
    return result, data


def save_local(result: dict) -> None:
    config.OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
    name = f"backtest_{result['interval']}" + ("_rolling" if result.get("rolling") else "")
    (config.OUTPUT_DIR / f"{name}.json").write_text(json.dumps(result, default=str, indent=1))
    (config.OUTPUT_DIR / f"{name}.md").write_text(to_markdown(result), encoding="utf-8")


def save_db(db, result: dict, params: dict, request_id: str | None = None) -> str:
    """Store a run in backtest_runs (the curve separately, it can be long)."""
    metrics = {k: v for k, v in result.items() if k != "equity_curve"}
    row = db.insert("backtest_runs", {"request_id": request_id, "params": params, "metrics": metrics,
                                      "equity_curve": result.get("equity_curve", [])})[0]
    return row["id"]


def run(symbols: list[str] | None = None, interval: str = config.BASE_INTERVAL,
        start: str = config.HISTORY_START, first_test: str | None = None,
        last_test: str | None = None, save: bool = True, rolling: bool = False) -> dict:
    result, _ = evaluate(symbols, interval, start, first_test, last_test, rolling)
    if save:
        save_local(result)
    log(f"done in {result['runtime_s']}s")
    return result
