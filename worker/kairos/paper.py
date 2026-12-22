"""Hourly paper check (spec section 3 flow 3, section 8 and 10).

1. Your "buy at a price" orders: bought when the price reaches yours (1-minute candles).
2. Replay every open paper trade on closed 1h candles (same rules as the backtest).
3. On exit: cause tags + a short AI "why".
4. Loss-limit pause and equity per account.
5. Score DUMP warnings and news brakes whose horizon has passed, and mark every
   regular check 16 hours later (the live report card).
6. Save a performance snapshot (so pages load fast) and a heartbeat.
7. The hot coins list, and its 24-hour scoreboard.
8. The news watch: new headlines about coins in open trades, scored by the AI,
   so big news between the 4-hour checks shows on the dashboard (warning only).
Also: USD/IDR rate once a day, a monthly AI summary, and small clean-ups.
"""

from __future__ import annotations

import numpy as np
import pandas as pd

from kairos import ai, config, hot, http, news_watch, safety
from kairos.analyze import ensure_accounts, ensure_settings, load_active_model
from kairos.data.history import INTERVAL_HOURS
from kairos.data.market import get_provider
from kairos.db import DB, now_iso
from kairos.labels import triple_barrier
from kairos.performance import cause_tags, equity_curve, max_drawdown, patterns, trade_metrics
from kairos.trading import simulate_trade

HOUR = pd.Timedelta(hours=1)
MINUTE = pd.Timedelta(minutes=1)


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


# ---------------------------------------------------------------- "buy at a price" orders

def fill_orders(db: DB) -> dict:
    """Your waiting orders: bought in the first minute the price reaches yours.

    Every whole minute after you placed the order counts, so a quick dip is never
    missed, even when a run is late. If the price opened below yours, you get
    that better price (like a real exchange). Unfilled orders end at their expiry.
    """
    provider = get_provider()
    orders = db.select("practice_orders", {"status": "eq.waiting"}, order="placed_at.asc")
    stats = {"waiting": len(orders), "filled": 0, "expired": 0}
    now = pd.Timestamp.now(tz="UTC").floor("min")
    for o in orders:
        start = ts(o["checked_until"] or o["placed_at"]).ceil("min")
        expires = ts(o["expires_at"])
        end = min(now, expires)
        c = provider.klines_range(o["symbol"], "1m", start, end) if end > start else None
        hit = c[c["low"] <= o["limit_price"]] if c is not None and len(c) else None
        if hit is not None and len(hit):
            t = hit.index[0]
            price = min(float(o["limit_price"]), float(hit["open"].iloc[0]))
            if open_from_order(db, o, t, price):
                stats["filled"] += 1
        elif now >= expires:
            db.update("practice_orders", {"id": f"eq.{o['id']}", "status": "eq.waiting"},
                      {"status": "expired", "checked_until": expires.isoformat(),
                       "note": "The price never reached yours before the order ended."})
            stats["expired"] += 1
        else:
            done_until = c.index[-1] + MINUTE if c is not None and len(c) else start
            db.update("practice_orders", {"id": f"eq.{o['id']}", "status": "eq.waiting"},
                      {"checked_until": done_until.isoformat()})
    return stats


def open_from_order(db: DB, o: dict, t: pd.Timestamp, price: float) -> bool:
    """Turn a filled order into an open practice trade (same rules as a normal buy)."""
    # Claim the order first: if you cancelled it a moment ago, nothing is bought
    claimed = db.update("practice_orders", {"id": f"eq.{o['id']}", "status": "eq.waiting"},
                        {"status": "filled", "filled_at": t.isoformat(), "fill_price": price})
    if not claimed:
        return False
    acc = db.select("paper_accounts", {"id": f"eq.{o['account_id']}"})[0]
    open_trades = db.select("paper_trades", {"account_id": f"eq.{acc['id']}", "status": "eq.open"})
    value = acc["start_balance_usd"] * acc["equity_multiplier"]
    size = min(o["amount_usd"] / value, safety.available_size(open_trades))
    problem = None
    if not safety.can_open(o["symbol"], open_trades):
        problem = "You already had an open trade on this coin, so the order was not bought."
    elif size < 0.0005:
        problem = "Not enough free practice money when the price was reached."
    if problem:
        db.update("practice_orders", {"id": f"eq.{o['id']}"}, {"status": "cancelled", "note": problem})
        return False
    trade = db.insert("paper_trades", {
        "account_id": acc["id"], "symbol": o["symbol"], "opened_at": t.isoformat(), "entry": price,
        "stop": o["stop"], "tps": o["tps"], "tp_fracs": o.get("tp_fracs"), "size_pct": size,
        "source": "manual", "time_limit_hours": None, "entry_kind": "limit",
    })[0]
    db.insert("trade_snapshots", {"trade_id": trade["id"], "kind": "entry", "taken_at": t.isoformat(), "data": {
        "kairos": o.get("kairos"),
        "order": {"placed_at": o["placed_at"], "limit_price": o["limit_price"], "expires_at": o["expires_at"]},
    }})
    db.update("practice_orders", {"id": f"eq.{o['id']}"}, {"trade_id": trade["id"]})
    return True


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
        now = pd.Timestamp.now(tz="UTC")
        # Your trades start in the middle of an hour: check that first hour minute by minute
        first_minutes = None
        if tr.get("source") == "manual" and opened != opened.floor("h"):
            first_minutes = provider.klines_range(sym, "1m", opened.floor("min"), min(opened.ceil("h"), now))
        res = simulate_trade(opened, tr["entry"], tr["stop"], tr["tps"], candles,
                             fractions=tr.get("tp_fracs"),
                             time_stop_hours=tr.get("time_limit_hours", config.TIME_STOP_HOURS),
                             close_at=close_at, close_price=close_price,
                             limit_entry=tr.get("entry_kind") == "limit", first_minutes=first_minutes)
        values = {"fills": res.fills, "tp_hits": res.tp_hits}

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


# ---------------------------------------------------------------- DUMP warnings (6.7) and news brakes

def barrier_label(provider, w: dict, now: pd.Timestamp, candles: pd.DataFrame | None = None) -> float | None:
    """After a call: did the price rise 1R first (+1), fall 1R first (-1) or neither (0)?
    R = 1.5 x ATR at the call, the same rule as the model's labels. None = not over yet.
    candles: 1h candles already loaded for this coin (from before the call), to save requests."""
    start = ts(w["candle_close"])
    end = start + pd.Timedelta(hours=w["horizon_hours"])
    if end > now:
        return None  # horizon not over yet
    c = candles if candles is not None else provider.klines_since(w["symbol"], "1h", start)
    c = c[(c.index >= start) & (c.index < end)]
    if c.empty or c.index[-1] < end - pd.Timedelta(hours=2):
        return None  # the candles stop before the end: wait, a "neither" now could be wrong
    high = np.r_[w["entry"], c["high"].to_numpy()]
    low = np.r_[w["entry"], c["low"].to_numpy()]
    close = np.r_[w["entry"], c["close"].to_numpy()]
    return float(triple_barrier(high, low, close, np.full(len(high), w["atr"]), len(c), config.BARRIER_ATR_MULT)[0])


def resolve_dump_warnings(db: DB) -> int:
    provider = get_provider()
    now = pd.Timestamp.now(tz="UTC")
    done = 0
    for w in db.select("dump_warnings", {"resolved_at": "is.null"}):
        label = barrier_label(provider, w, now)
        if label is None:
            continue
        db.update("dump_warnings", {"id": f"eq.{w['id']}"}, {"resolved_at": now_iso(), "success": bool(label == -1)})
        done += 1
    return done


def resolve_news_brakes(db: DB) -> int:
    """Each time big bad news stopped a buy: would that buy have won or lost?"""
    provider = get_provider()
    now = pd.Timestamp.now(tz="UTC")
    done = 0
    for b in db.select("news_brakes", {"resolved_at": "is.null"}):
        label = barrier_label(provider, b, now)
        if label is None:
            continue
        outcome = "win_missed" if label == 1 else "loss_avoided" if label == -1 else "neither"
        db.update("news_brakes", {"id": f"eq.{b['id']}"}, {"resolved_at": now_iso(), "outcome": outcome})
        done += 1
    return done


def grade_checks(db: DB) -> int:
    """The live report card: mark every regular check once its 16 hours are over.

    outcome 1 = the price rose 1R first, -1 = it fell 1R first, 0 = neither. Only
    regular (scheduled) checks count: a check you asked for repeats a regular one,
    and counting it twice would skew the card.
    """
    provider = get_provider()
    now = pd.Timestamp.now(tz="UTC")
    rows = db.select("reports", {"scheduled": "eq.true", "low_liquidity": "eq.false", "graded_at": "is.null",
                                 "p_up": "not.is.null", "atr": "not.is.null", "entry": "not.is.null"},
                     select="id,symbol,interval,candle_time,entry,atr,horizon_hours",
                     order="candle_time.asc", limit=500)
    due: dict[str, list[tuple[dict, pd.Timestamp, int]]] = {}
    for r in rows:
        close = ts(r["candle_time"]) + pd.Timedelta(hours=INTERVAL_HOURS.get(r["interval"], 4))
        horizon = r.get("horizon_hours") or config.HORIZON_HOURS_BY_INTERVAL.get(r["interval"], 16)
        if close + pd.Timedelta(hours=horizon) <= now:
            due.setdefault(r["symbol"], []).append((r, close, horizon))
    done = 0
    for symbol, items in due.items():
        # One download per coin for all its checks (they are in time order)
        candles = provider.klines_since(symbol, "1h", items[0][1])
        for r, close, horizon in items:
            w = {"symbol": symbol, "candle_close": close.isoformat(), "horizon_hours": horizon,
                 "entry": r["entry"], "atr": r["atr"]}
            label = barrier_label(provider, w, now, candles)
            if label is None and now - close < pd.Timedelta(days=3):
                continue  # candles not available yet: try again next hour
            # After 3 days without candles (coin delisted?) it is closed without a mark
            db.update("reports", {"id": f"eq.{r['id']}"},
                      {"outcome": None if label is None else int(label), "graded_at": now_iso()})
            done += 1
    return done


# ---------------------------------------------------------------- run

def cleanup(db: DB) -> None:
    now = pd.Timestamp.now(tz="UTC")
    db.delete("news_items", {"fetched_at": f"lt.{(now - pd.Timedelta(days=120)).isoformat()}"})
    db.delete("runs", {"started_at": f"lt.{(now - pd.Timedelta(days=30)).isoformat()}"})
    db.delete("trade_snapshots", {"kind": "eq.update",
                                  "taken_at": f"lt.{(now - pd.Timedelta(days=180)).isoformat()}"})
    db.delete("hot_lists", {"created_at": f"lt.{(now - pd.Timedelta(days=3)).isoformat()}"})  # pages show the newest
    db.delete("watched_news", {"created_at": f"lt.{(now - pd.Timedelta(days=config.NEWS_WATCH_KEEP_DAYS)).isoformat()}"})


def run() -> int:
    db = DB()
    if db.backup_run_not_needed("paper", 40):
        log("paper check: already done by the Supabase timer")
        return 0
    run_id = db.start_run("paper")
    details: dict = {}
    try:
        settings = ensure_settings(db)
        accounts = ensure_accounts(db, settings)
        update_fx(db)
        details["orders"] = fill_orders(db)
        btc_1h = get_provider().klines("BTCUSDT", "1h", 1000)
        details["trades"] = update_trades(db, btc_1h)
        update_accounts(db, settings, db.select("paper_accounts", order="created_at.asc"))
        details["dump_resolved"] = resolve_dump_warnings(db)
        details["brakes_resolved"] = resolve_news_brakes(db)
        try:  # the report card is extra: a failure here must not fail the trade check
            details["checks_graded"] = grade_checks(db)
        except Exception as e:
            details["grade_error"] = f"{type(e).__name__}: {str(e)[:200]}"
        try:  # the hot list is extra: a failure here must not fail the trade check
            model, model_row = load_active_model(db)
            details["hot"] = hot.build(db, get_provider(), model, model_row, settings.get("risk_pct", config.RISK_PCT))
            details["hot_scored"] = hot.score_picks(db, get_provider())
        except Exception as e:
            details["hot_error"] = f"{type(e).__name__}: {str(e)[:200]}"
        try:  # after the hot list, which already read the news sites this run (shared cache)
            details["news_watch"] = news_watch.watch(db)
        except Exception as e:
            details["news_watch_error"] = f"{type(e).__name__}: {str(e)[:200]}"
        cleanup(db)
        db.finish_run(run_id, "ok", details)
        log("paper check: ok")
        return 0
    except Exception as e:
        details["fatal"] = f"{type(e).__name__}: {str(e)[:300]}"
        db.finish_run(run_id, "error", details)
        log(f"paper check failed: {type(e).__name__}")
        return 1
