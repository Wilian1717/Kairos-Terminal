"""Analysis runs (spec section 3, flows 1 and 2).

Scheduled (every 4h): analyze the watchlist and open paper trades on PUMP calls.
On demand (Analyze button): analyze one coin and update the request row.
On-demand calls are saved and shown, but don't open paper trades: the
backtest only tested calls made on the 4h schedule, so paper trades stick to that.
"""

from __future__ import annotations

import pandas as pd

from kairos import ai, config, safety
from kairos.data.history import INTERVAL_HOURS
from kairos.data.market import get_provider
from kairos.db import DB, now_iso
from kairos.features import compute_features
from kairos.model import KairosModel
from kairos.news import failed_sources, fetch_news
from kairos.report import build_report, confidence


def log(msg: str) -> None:
    # Public repo = public logs: never print prices, calls, balances or P&L here
    print(msg, flush=True)


# ---------------------------------------------------------------- setup rows

def ensure_settings(db: DB) -> dict:
    rows = db.select("settings", {"owner_id": f"eq.{db.owner_id}"})
    if rows:
        return rows[0]
    return db.insert("settings", {"owner_id": db.owner_id, "currency": "USD", "risk_pct": config.RISK_PCT,
                                  "loss_limit_streak": config.LOSS_LIMIT_STREAK,
                                  "pause_hours": config.PAUSE_HOURS, "watchlist": config.WATCHLIST})[0]


def ensure_accounts(db: DB, settings: dict) -> list[dict]:
    """All accounts. Makes Kairos's "Main" account if it has none yet.

    kind 'auto' = Kairos trades it. kind 'manual' = you trade it by hand.
    """
    rows = db.select("paper_accounts", order="created_at.asc")
    if any(r.get("kind", "auto") == "auto" for r in rows):
        return rows
    return rows + db.insert("paper_accounts", {"name": "Main", "start_balance_usd": config.DEFAULT_START_BALANCE_USD,
                                               "risk_pct": settings.get("risk_pct", config.RISK_PCT)})


def load_active_model(db: DB) -> tuple[KairosModel | None, dict | None]:
    rows = db.select("model_versions", {"active": "eq.true"}, order="created_at.desc", limit=1)
    if not rows:
        return None, None
    return KairosModel.from_json(db.download("models", rows[0]["storage_path"]).decode()), rows[0]


# ---------------------------------------------------------------- paper trades

def open_paper_trades(db: DB, report_row: dict, rep: dict, feats_row: pd.Series, news: list[dict],
                      ai_news: dict, accounts: list[dict]) -> int:
    """Open one paper trade per active account (spec 8), unless a safety rule says no."""
    bar = pd.Timedelta(hours=INTERVAL_HOURS[rep["interval"]])
    opened_at = pd.Timestamp(rep["candle_time"]) + bar   # the call candle has just closed
    stop_dist = (rep["entry"] - rep["stop_loss"]) / rep["entry"]
    big_news = any((ai_news.get(n["id"], {}).get("importance") or 0) >= 4 for n in news)
    opened = 0
    for acc in accounts:
        if acc.get("kind") == "manual":
            continue  # your own account: only you open trades there
        if acc["status"] != "active" or safety.is_paused(acc.get("paused_until")):
            continue
        open_trades = db.select("paper_trades", {"account_id": f"eq.{acc['id']}", "status": "eq.open"})
        if not safety.can_open(rep["symbol"], open_trades):
            continue
        size = min(acc["risk_pct"] / stop_dist, config.MAX_POSITION_PCT, safety.available_size(open_trades))
        if size < 0.01:
            continue  # no free balance left
        trade = db.insert("paper_trades", {
            "account_id": acc["id"], "report_id": report_row["id"], "symbol": rep["symbol"],
            "opened_at": opened_at.isoformat(), "entry": rep["entry"], "stop": rep["stop_loss"],
            "tps": [t["price"] for t in rep["tps"]], "size_pct": size, "confidence": rep["confidence"],
            "setup": rep["tags"]["setup"], "btc_mood": rep["tags"]["btc_mood"], "big_news": big_news,
        })[0]
        db.insert("trade_snapshots", {"trade_id": trade["id"], "kind": "entry", "taken_at": opened_at.isoformat(),
                                      "data": {
            "features": rep["indicators"], "levels": rep["levels"], "tags": rep["tags"],
            "confidence": rep["confidence"], "p_up": rep["p_up"], "p_down": rep["p_down"],
            "stop_atr": rep["indicators"].get("stop_atr"), "move_4h_atr": rep["indicators"].get("move_4h_atr"),
            "vol_z_24h": rep["indicators"].get("vol_z_24h"), "dist_ema200": rep["indicators"].get("dist_ema200"),
            "btc_ret_24h": None if pd.isna(feats_row.get("btc_ret_24h")) else float(feats_row.get("btc_ret_24h")),
            "news": [{"title": n["title"], "published_at": n["published_at"],
                      **ai_news.get(n["id"], {})} for n in news],
        }})
        opened += 1
    return opened


# ---------------------------------------------------------------- one coin

def analyze_symbol(db: DB, symbol: str, model: KairosModel | None, model_row: dict | None,
                   settings: dict, accounts: list[dict], btc_cache: dict, scheduled: bool) -> dict:
    provider = get_provider()
    interval = (model.meta.get("interval") if model else None) or config.BASE_INTERVAL
    if interval not in btc_cache:
        btc_cache[interval] = provider.klines("BTCUSDT", interval, 1000)
    candles = provider.klines(symbol, interval, 1000)
    if len(candles) < 300:
        raise RuntimeError("not enough candle history for this coin")
    volume = provider.quote_volume_24h(symbol)
    feats = compute_features(candles, interval, symbol, btc_cache[interval])
    if scheduled and db.select("reports", {"symbol": f"eq.{symbol}", "candle_time": f"eq.{feats.index[-1].isoformat()}",
                                           "scheduled": "eq.true"}, select="id", limit=1):
        return {"skipped": "already checked this candle"}  # GitHub's backup timer repeated a run
    proba = model.predict_proba(feats.iloc[[-1]])[0] if model else None
    hit_table = (model_row or {}).get("metrics", {}).get("hit_rates_by_bucket")
    rep = build_report(symbol, interval, candles, feats, proba, hit_table, volume,
                       settings.get("risk_pct", config.RISK_PCT))

    main = next((a for a in accounts if a.get("kind", "auto") == "auto"), None)
    rep["paused"] = bool(main and safety.is_paused(main.get("paused_until")))

    news = fetch_news(symbol)
    out = ai.explain_report(rep, news)
    ai_news = {n.id: n.model_dump() for n in out.news} if out else {}

    # Safety rule: big bad news about the coin turns a PUMP into SKIP (never the other way)
    brake = safety.news_brake(rep["call"], symbol, news, ai_news)
    if brake:
        brake["was"] = {"call": rep["call"], "confidence": rep["confidence"], "stop_loss": rep["stop_loss"],
                        "tps": rep["tps"], "size_pct": rep["size_pct"]}
        rep.update({"call": "SKIP", "confidence": confidence("SKIP", rep["p_up"], rep["p_down"]),
                    "stop_loss": None, "tps": [], "size_pct": None, "news_brake": brake})
        again = ai.explain_report(rep, news)  # explain the wait, with the headline as the reason
        if again and out:
            out = again.model_copy(update={"news": out.news})  # keep the ratings that pulled the brake

    row = db.insert("reports", {
        "symbol": symbol, "interval": interval, "candle_time": rep["candle_time"], "call": rep["call"],
        "p_up": rep["p_up"], "p_down": rep["p_down"], "confidence": rep["confidence"],
        "entry": rep["entry"], "stop_loss": rep["stop_loss"], "tps": rep["tps"], "size_pct": rep["size_pct"],
        "atr": rep["atr"], "levels": rep["levels"], "indicators": rep["indicators"], "tags": rep["tags"],
        "plan": rep.get("plan"), "news_brake": rep.get("news_brake"),
        "chart_explanation": out.chart_explanation if out else None,
        "news_summary": out.news_summary if out else None,
        "risk_notes": out.risk_notes if out else None, "ai_ok": out is not None,
        "model_version": (model_row or {}).get("version"), "horizon_hours": rep["horizon_hours"],
        "paused": rep["paused"], "low_liquidity": rep["low_liquidity"], "scheduled": scheduled,
    })[0]
    if news:
        db.insert("news_items", [{
            "report_id": row["id"], "symbol": symbol, "source": n["source"], "title": n["title"],
            "url": n["url"], "published_at": n["published_at"], "fetched_at": n["fetched_at"],
            "sentiment": ai_news.get(n["id"], {}).get("sentiment"),
            "importance": ai_news.get(n["id"], {}).get("importance"),
            "type": ai_news.get(n["id"], {}).get("type"),
        } for n in news])

    opened = 0
    if rep["call"] == "PUMP" and scheduled and not rep["paused"]:
        opened = open_paper_trades(db, row, rep, feats.iloc[-1], news, ai_news, accounts)
    if brake:
        # Scored later (paper run): did the brake avoid a loss or miss a win?
        bar = pd.Timedelta(hours=INTERVAL_HOURS[interval])
        db.insert("news_brakes", {
            "report_id": row["id"], "symbol": symbol,
            "candle_close": (pd.Timestamp(rep["candle_time"]) + bar).isoformat(),
            "entry": rep["entry"], "atr": rep["atr"], "horizon_hours": rep["horizon_hours"],
            "headline": {k: v for k, v in brake.items() if k != "was"}})
    if rep["call"] == "DUMP":
        bar = pd.Timedelta(hours=INTERVAL_HOURS[interval])
        db.insert("dump_warnings", {
            "report_id": row["id"], "symbol": symbol,
            "candle_close": (pd.Timestamp(rep["candle_time"]) + bar).isoformat(),
            "entry": rep["entry"], "atr": rep["atr"], "horizon_hours": rep["horizon_hours"]})
    info = {"report_id": row["id"], "ai_ok": out is not None, "news": len(news), "trades_opened": opened}
    if out is None:
        info["ai_error"] = ai.last_error
    return info


# ---------------------------------------------------------------- run

def run(symbol: str | None = None, request_id: str | None = None) -> int:
    db = DB()
    run_id = db.start_run("analyze")
    details: dict = {"symbols": {}, "errors": {}}
    if request_id:
        db.update("analysis_requests", {"id": f"eq.{request_id}"}, {"status": "running", "started_at": now_iso()})
    try:
        settings = ensure_settings(db)
        accounts = ensure_accounts(db, settings)
        model, model_row = load_active_model(db)
        details["model"] = (model_row or {}).get("version")
        if symbol and not safety.valid_symbol(symbol):
            raise ValueError("invalid symbol")
        symbols = [symbol] if symbol else settings["watchlist"]
        btc_cache: dict = {}
        last_report = None
        for s in symbols:
            try:
                info = analyze_symbol(db, s, model, model_row, settings, accounts, btc_cache,
                                      scheduled=symbol is None)
                details["symbols"][s] = {k: v for k, v in info.items() if k != "report_id"}
                if info.get("report_id"):
                    last_report = info["report_id"]
                    log(f"{s}: saved")
                else:
                    log(f"{s}: skipped, already checked")
            except Exception as e:  # one bad coin must not stop the others
                details["errors"][s] = f"{type(e).__name__}: {str(e)[:200]}"
                log(f"{s}: failed ({type(e).__name__})")
        details["failed_sources"] = sorted(set(failed_sources))
        ok = not details["errors"]
        if request_id:
            db.update("analysis_requests", {"id": f"eq.{request_id}"}, {
                "status": "done" if last_report else "error", "result_id": last_report,
                "error": None if last_report else "; ".join(details["errors"].values())[:500],
                "finished_at": now_iso()})
        db.finish_run(run_id, "ok" if ok else "error", details)
        return 0 if last_report or ok else 1
    except Exception as e:
        details["fatal"] = f"{type(e).__name__}: {str(e)[:300]}"
        if request_id:
            db.update("analysis_requests", {"id": f"eq.{request_id}"},
                      {"status": "error", "error": details["fatal"], "finished_at": now_iso()})
        db.finish_run(run_id, "error", details)
        log(f"analyze failed: {type(e).__name__}")
        return 1
