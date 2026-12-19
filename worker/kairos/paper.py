"""Hourly paper check (spec section 3 flow 3, section 8 and 10).

1. Replay every open paper trade on closed 1h candles (same rules as the backtest).
2. On exit: cause tags + a short AI "why".
3. Loss-limit pause and equity per account.
4. Score DUMP warnings whose horizon has passed.
5. Save a performance snapshot (so pages load fast) and a heartbeat.
Also: USD/IDR rate once a day, a monthly AI summary, and small clean-ups.
"""

from __future__ import annotations

import numpy as np
import pandas as pd

from kairos import ai, config, http, safety
from kairos.analyze import ensure_accounts, ensure_settings
from kairos.data.market import get_provider
from kairos.db import DB, now_iso
from kairos.labels import triple_barrier
from kairos.performance import cause_tags, equity_curve, max_drawdown, patterns, trade_metrics
from kairos.trading import simulate_trade

HOUR = pd.Timedelta(hours=1)


def log(msg: str) -> None:
    print(msg, flush=True)  # public logs: no prices, balances or P&L


def ts(x) -> pd.Timestamp:
    return pd.Timestamp(x).tz_convert("UTC") if pd.Timestamp(x).tzinfo else pd.Timestamp(x, tz="UTC")


def price_at(candles: pd.DataFrame, when: pd.Timestamp) -> float | None:
    """Close of the last 1h candle that finished at or before `when`."""
    done = candles[candles.index + HOUR <= when]
    return float(done["close"].iloc[-1]) if len(done) else None


# ---------------------------------------------------------------- FX (13.5)

def update_fx(db: DB) -> None:
    today = pd.Timestamp.now(tz="UTC").date().isoformat()
    if db.select("fx_rates", {"date": f"eq.{today}"}):
        return
    try:
        data = http.get(config.FX_URL).json()
        db.insert("fx_rates", {"date": today, "usd_idr": float(data["rate"])}, upsert=True, on_conflict="date")
    except Exception:
        log("fx: failed")


# ---------------------------------------------------------------- open trades

def update_trades(db: DB, btc_1h: pd.DataFrame) -> dict:
    provider = get_provider()
    trades = db.select("paper_trades", {"status": "eq.open"})
    candle_cache: dict[str, pd.DataFrame] = {}
    stats = {"open": len(trades), "closed_now": 0}
    for tr in trades:
        sym = tr["symbol"]
        opened = ts(tr["opened_at"])
        if sym not in candle_cache:
            first = min(ts(t["opened_at"]) for t in trades if t["symbol"] == sym)
            candle_cache[sym] = provider.klines_since(sym, "1h", first)
        candles = candle_cache[sym]
        # Your own trades may have fewer targets, no time limit, or a "Sell now" request
        close_at = ts(tr["close_requested_at"]) if tr.get("close_requested_at") else None
        close_price = None
        if close_at is not None:
            close_price = provider.price_at(sym, close_at) or price_at(candles, close_at) or tr["entry"]
        res = simulate_trade(opened, tr["entry"], tr["stop"], tr["tps"], candles,
                             fractions=tr.get("tp_fracs"),
                             time_stop_hours=tr.get("time_limit_hours", config.TIME_STOP_HOURS),
                             close_at=close_at, close_price=close_price)
        values = {"fills": res.fills, "tp_hits": res.tp_hits}
        now = pd.Timestamp.now(tz="UTC")

        # Hourly snapshot while open (spec 10): BTC move, new headlines, volume
        btc_entry, btc_now = price_at(btc_1h, opened), price_at(btc_1h, now)
        news_since = db.select("news_items", {"symbol": f"eq.{sym}", "published_at": f"gte.{opened.isoformat()}"},
                               select="title,published_at,sentiment,importance", order="published_at.desc",
                               limit=10)
        last_price = float(candles["close"].iloc[-1]) if len(candles) else None
        vol = candles["volume"].tail(24)
        vol_z = float((vol.iloc[-1] - vol.mean()) / vol.std()) if len(vol) > 2 and vol.std() > 0 else None
        snap = {"btc_move": (btc_now / btc_entry - 1) if btc_entry and btc_now else None,
                "price": last_price, "headlines": news_since, "volume_z": vol_z}

        if res.status == "closed":
            values.update({"status": "closed", "closed_at": res.closed_at.isoformat(),
                           "exit_reason": res.exit_reason, "r_multiple": res.r_multiple, "pnl_pct": res.pnl_pct})
            closed_at = res.closed_at
            btc_exit = price_at(btc_1h, closed_at)
            btc_move = (btc_exit / btc_entry - 1) if btc_entry and btc_exit else None
            entry_snap = db.select("trade_snapshots", {"trade_id": f"eq.{tr['id']}", "kind": "eq.entry"}, limit=1)
            entry_data = entry_snap[0]["data"] if entry_snap else {}
            after = [h for h in news_since if h.get("published_at") and ts(h["published_at"]) <= closed_at]
            tags = cause_tags(entry_data, btc_move, after)
            why = ai.explain_trade({
                "coin": sym.removesuffix("USDT"), "result_r": round(res.r_multiple, 2),
                "who_traded": "the user, by hand" if tr.get("source") == "manual" else "Kairos",
                "exit_reason": res.exit_reason, "cause_tags": tags,
                "btc_change_pct": None if btc_move is None else round(btc_move * 100, 2),
                "headlines": [{"title": h["title"], "published_at": h["published_at"][:16],
                               "sentiment": h.get("sentiment")} for h in after[:6]],
            })
            values.update({"cause_tags": tags, "why_text": why})
            db.insert("trade_snapshots", {"trade_id": tr["id"], "kind": "exit", "taken_at": closed_at.isoformat(),
                                          "data": {**snap, "btc_move": btc_move, "cause_tags": tags}})
            stats["closed_now"] += 1
        else:
            db.insert("trade_snapshots", {"trade_id": tr["id"], "kind": "update", "taken_at": now.isoformat(),
                                          "data": snap})
        db.update("paper_trades", {"id": f"eq.{tr['id']}"}, values)
    return stats


# ---------------------------------------------------------------- accounts and performance

def buy_and_hold_since(start: pd.Timestamp, symbols: list[str]) -> dict | None:
    provider = get_provider()
    rel = []
    try:
        for s in symbols:
            c = provider.klines_since(s, "1h", start)["close"]
            if len(c) > 1:
                rel.append(c / c.iloc[0])
    except Exception:
        return None
    if not rel:
        return None
    port = pd.concat(rel, axis=1).ffill().mean(axis=1)
    return {"total_return": float(port.iloc[-1] - 1), "max_drawdown": max_drawdown(port.tolist())}


def update_accounts(db: DB, settings: dict, accounts: list[dict]) -> None:
    dumps = db.select("dump_warnings", {"resolved_at": "not.is.null"}, select="success")
    dump_acc = (sum(1 for d in dumps if d["success"]) / len(dumps)) if dumps else None
    for acc in accounts:
        rows = db.select("paper_trades", {"account_id": f"eq.{acc['id']}"}, order="opened_at.asc")
        closed = [r for r in rows if r["status"] == "closed" and r["r_multiple"] is not None]
        until = None if acc.get("kind") == "manual" else \
            safety.paused_until(closed, settings["loss_limit_streak"], settings["pause_hours"])
        trades = [{**r, "size_frac": r["size_pct"], "closed_at": ts(r["closed_at"])} for r in closed]
        curve = equity_curve(trades)
        eq = curve[-1]["equity"] if curve else 1.0
        db.update("paper_accounts", {"id": f"eq.{acc['id']}"},
                  {"paused_until": until.isoformat() if until is not None else None, "equity_multiplier": eq})

        m = trade_metrics(trades)
        m.update({
            "enough_data": len(closed) >= config.MIN_TRADES_FOR_CONCLUSIONS,
            "open_trades": sum(1 for r in rows if r["status"] == "open"),
            "equity_multiplier": eq,
            "equity_curve": [{"time": ts(acc["start_at"]).isoformat(), "equity": 1.0}] + curve,
            "dump_accuracy": dump_acc, "dump_warnings": len(dumps),
            "paused_until": until.isoformat() if until is not None else None,
            "buy_and_hold": buy_and_hold_since(ts(acc["start_at"]), settings["watchlist"]),
        })
        db.insert("performance_snapshots", {"account_id": acc["id"], "metrics": m, "patterns": patterns(trades)})
        # Pages only read the newest snapshot: keep 2 days, drop the rest (stays far below 500 MB)
        cutoff = (pd.Timestamp.now(tz="UTC") - pd.Timedelta(days=2)).isoformat()
        db.delete("performance_snapshots", {"account_id": f"eq.{acc['id']}", "created_at": f"lt.{cutoff}"})
        monthly_summary(db, acc, trades)


def monthly_summary(db: DB, acc: dict, trades: list[dict]) -> None:
    """Once a month: AI lists patterns and suggests rule changes to test (spec 10)."""
    if acc.get("kind") == "manual":
        return  # the summary suggests changes to Kairos's rules, so it is only for Kairos's accounts
    now = pd.Timestamp.now(tz="UTC")
    last_month = (now.tz_localize(None).to_period("M") - 1)
    month_start = last_month.start_time.tz_localize("UTC")
    if ts(acc["start_at"]) >= month_start + pd.DateOffset(months=1):
        return  # the account did not exist last month
    if db.select("monthly_summaries", {"account_id": f"eq.{acc['id']}", "month": f"eq.{month_start.date()}"}):
        return
    month_trades = [t for t in trades if month_start <= t["closed_at"] < month_start + pd.DateOffset(months=1)]
    if month_trades:
        text = ai.monthly_summary({"month": str(last_month), "metrics": trade_metrics(month_trades),
                                   "patterns": patterns(month_trades)})
    else:
        text = "No paper trades closed last month, so there are no patterns to report."
    db.insert("monthly_summaries", {"account_id": acc["id"], "month": str(month_start.date()), "text": text})


# ---------------------------------------------------------------- DUMP warnings (6.7)

def resolve_dump_warnings(db: DB) -> int:
    provider = get_provider()
    now = pd.Timestamp.now(tz="UTC")
    done = 0
    for w in db.select("dump_warnings", {"resolved_at": "is.null"}):
        start = ts(w["candle_close"])
        end = start + pd.Timedelta(hours=w["horizon_hours"])
        if end > now:
            continue  # horizon not over yet
        c = provider.klines_since(w["symbol"], "1h", start)
        c = c[c.index < end]
        if c.empty:
            continue
        # Same rule as the labels: fell 1R before rising 1R (R = 1.5 x ATR at the call)
        high = np.r_[w["entry"], c["high"].to_numpy()]
        low = np.r_[w["entry"], c["low"].to_numpy()]
        close = np.r_[w["entry"], c["close"].to_numpy()]
        label = triple_barrier(high, low, close, np.full(len(high), w["atr"]), len(c), config.BARRIER_ATR_MULT)[0]
        db.update("dump_warnings", {"id": f"eq.{w['id']}"}, {"resolved_at": now_iso(), "success": bool(label == -1)})
        done += 1
    return done


# ---------------------------------------------------------------- run

def cleanup(db: DB) -> None:
    now = pd.Timestamp.now(tz="UTC")
    db.delete("news_items", {"fetched_at": f"lt.{(now - pd.Timedelta(days=120)).isoformat()}"})
    db.delete("runs", {"started_at": f"lt.{(now - pd.Timedelta(days=30)).isoformat()}"})
    db.delete("trade_snapshots", {"kind": "eq.update",
                                  "taken_at": f"lt.{(now - pd.Timedelta(days=180)).isoformat()}"})


def run() -> int:
    db = DB()
    run_id = db.start_run("paper")
    details: dict = {}
    try:
        settings = ensure_settings(db)
        accounts = ensure_accounts(db, settings)
        update_fx(db)
        btc_1h = get_provider().klines("BTCUSDT", "1h", 1000)
        details["trades"] = update_trades(db, btc_1h)
        update_accounts(db, settings, db.select("paper_accounts", order="created_at.asc"))
        details["dump_resolved"] = resolve_dump_warnings(db)
        cleanup(db)
        db.finish_run(run_id, "ok", details)
        log("paper check: ok")
        return 0
    except Exception as e:
        details["fatal"] = f"{type(e).__name__}: {str(e)[:300]}"
        db.finish_run(run_id, "error", details)
        log(f"paper check failed: {type(e).__name__}")
        return 1
