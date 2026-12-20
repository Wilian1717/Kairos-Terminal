"""Hot coins: big coins that are in the news AND traded much more than usual.

Runs every hour with the paper check, and stays light on the free limits:
- one Binance request for every coin's last 24 hours,
- the news sites Kairos already reads, plus one Google News request,
- a daily-candle request only for coins that are in the news,
- one AI request, only when a coin joins the list (or its line is old).

Code picks the coins (rules in config.py). The AI only writes a short "why it's
in the news" line. Kairos's answer for each coin comes from the model alone.
Every coin that joins the list is saved as a "pick", and its price is checked
again 24 hours later: the scoreboard shows whether hot coins kept rising.
Hot never means "buy".
"""

from __future__ import annotations

import re
import statistics

import pandas as pd

from kairos import ai, config
from kairos.data.market import MarketData
from kairos.db import DB, now_iso
from kairos.news import mentions, recent_headlines

HOUR = pd.Timedelta(hours=1)


def liquid_coins(tickers: list[dict]) -> list[dict]:
    """Big USDT coins only (the same $50M rule as everywhere), no stablecoins or wrapped copies."""
    return [t for t in tickers
            if re.fullmatch(config.SYMBOL_PATTERN, t["symbol"])
            and t["symbol"].removesuffix("USDT") not in config.HOT_EXCLUDED
            and t["price"] > 0 and t["quote_volume"] >= config.HOT_MIN_QUOTE_VOLUME_USD]


def headlines_by_coin(coins: list[dict], headlines: list[dict]) -> dict[str, list[dict]]:
    """Headlines that name each coin in the title (strict: only clear names or tickers)."""
    out: dict[str, list[dict]] = {}
    for c in coins:
        hits = [h for h in headlines if mentions(h["title"], c["symbol"], strict=True)]
        if hits:
            out[c["symbol"]] = hits
    return out


def volume_ratio(daily_quote_volumes: list[float], quote_volume_24h: float) -> float | None:
    """The last 24 hours of trading vs a usual day (the middle value of recent days).

    The middle value (median) ignores one or two crazy days, so it is a fair "usual".
    """
    past = daily_quote_volumes[-config.HOT_VOLUME_DAYS:]
    if len(past) < 7:
        return None  # too new to know what a usual day is
    usual = statistics.median(past)
    return quote_volume_24h / usual if usual > 0 else None


def score(news_count: int, ratio: float) -> float:
    """More news and more trading than usual = hotter. Both are capped, so one huge
    number can't hide everything else."""
    return min(ratio, config.HOT_MAX_RATIO_IN_SCORE) * min(news_count, config.HOT_MAX_NEWS_IN_SCORE)


def pick(coins: list[dict], news: dict[str, list[dict]], ratios: dict[str, float | None]) -> list[dict]:
    """The hot list: enough news AND much more trading than usual, hottest first."""
    rows = []
    for c in coins:
        n, r = len(news.get(c["symbol"], [])), ratios.get(c["symbol"])
        if n >= config.HOT_MIN_NEWS and r is not None and r >= config.HOT_MIN_VOLUME_RATIO:
            rows.append({**c, "news_count": n, "volume_ratio": r, "score": score(n, r)})
    rows.sort(key=lambda x: -x["score"])
    return rows[:config.HOT_MAX_COINS]


def kairos_view(provider: MarketData, symbol: str, quote_volume: float, model, model_row: dict | None,
                btc_cache: dict, risk_pct: float) -> dict | None:
    """Kairos's answer from the chart alone (model, no AI, no news). None without a model."""
    from kairos.features import compute_features
    from kairos.report import build_report

    if model is None:
        return None
    interval = model.meta.get("interval") or config.BASE_INTERVAL
    if interval not in btc_cache:
        btc_cache[interval] = provider.klines("BTCUSDT", interval, 1000)
    candles = provider.klines(symbol, interval, 1000)
    if len(candles) < 300:
        return None  # too little history for the model
    feats = compute_features(candles, interval, symbol, btc_cache[interval])
    proba = model.predict_proba(feats.iloc[[-1]])[0]
    hit_table = (model_row or {}).get("metrics", {}).get("hit_rates_by_bucket")
    rep = build_report(symbol, interval, candles, feats, proba, hit_table, quote_volume, risk_pct)
    return {"call": rep["call"], "confidence": rep["confidence"], "p_up": rep["p_up"], "p_down": rep["p_down"],
            "candle_time": rep["candle_time"], "trained_on": symbol in config.COIN_IDS}


def build(db: DB, provider: MarketData, model, model_row: dict | None, risk_pct: float) -> dict:
    """Make and save this hour's hot list. Returns counts for the run log."""
    now = pd.Timestamp.now(tz="UTC")
    coins = liquid_coins(provider.tickers_24h())
    headlines = recent_headlines(24)
    news = headlines_by_coin(coins, headlines)

    ratios: dict[str, float | None] = {}
    for c in coins:
        if len(news.get(c["symbol"], [])) < config.HOT_MIN_NEWS:
            continue  # only coins in the news need their usual day looked up
        try:
            daily = provider.klines(c["symbol"], "1d", config.HOT_VOLUME_DAYS + 1)
            ratios[c["symbol"]] = volume_ratio(daily["quote_volume"].tolist(), c["quote_volume"])
        except Exception:
            ratios[c["symbol"]] = None
    hot = pick(coins, news, ratios)

    prev = db.select("hot_lists", order="created_at.desc", limit=1)
    prev_coins = {c["symbol"]: c for c in (prev[0]["coins"] if prev else [])}
    btc_cache: dict = {}
    out, need_why = [], []
    for h in hot:
        s = h["symbol"]
        item = {
            "symbol": s, "price": h["price"], "change_24h": h["change_24h"], "quote_volume": h["quote_volume"],
            "volume_ratio": round(h["volume_ratio"], 2), "news_count": h["news_count"],
            "headlines": [{"title": x["title"], "url": x["url"], "source": x["source"],
                           "published_at": x["published_at"]} for x in news[s][:3]],
            "why": None, "why_at": None, "kairos": None,
        }
        old = prev_coins.get(s)
        if old and old.get("why") and old.get("why_at") and \
                now - pd.Timestamp(old["why_at"]) < pd.Timedelta(hours=config.HOT_WHY_MAX_AGE_HOURS):
            item["why"], item["why_at"] = old["why"], old["why_at"]   # still fresh: no AI request
        else:
            need_why.append(item)
        try:
            item["kairos"] = kairos_view(provider, s, h["quote_volume"], model, model_row, btc_cache, risk_pct)
        except Exception:
            item["kairos"] = None
        out.append(item)

    ai_ok = None
    if need_why:
        lines = ai.explain_hot([{
            "coin": i["symbol"].removesuffix("USDT"),
            "change_24h_pct": None if i["change_24h"] is None else round(i["change_24h"] * 100, 1),
            "volume_ratio": round(i["volume_ratio"], 1),
            "headlines": [x["title"] for x in i["headlines"]],
        } for i in need_why])
        ai_ok = lines is not None
        for i in need_why:
            line = (lines or {}).get(i["symbol"].removesuffix("USDT"))
            if line:
                i["why"], i["why_at"] = line, now.isoformat()

    db.insert("hot_lists", {"coins": out, "scanned": len(coins), "headlines": len(headlines)})

    # Scoreboard: a coin counts as a new pick when it wasn't picked in the last 24 hours
    since = (now - pd.Timedelta(hours=config.HOT_SCORE_AFTER_HOURS)).isoformat()
    recent = {p["symbol"] for p in db.select("hot_picks", {"listed_at": f"gte.{since}"}, select="symbol")}
    new = [i for i in out if i["symbol"] not in recent]
    if new:
        db.insert("hot_picks", [{
            "symbol": i["symbol"], "listed_at": now.isoformat(), "price": i["price"],
            "change_24h": i["change_24h"], "volume_ratio": i["volume_ratio"], "news_count": i["news_count"],
            "call": (i["kairos"] or {}).get("call"),
        } for i in new])
    return {"hot": len(out), "scanned": len(coins), "headlines": len(headlines), "new_picks": len(new),
            "ai_ok": ai_ok}


def score_picks(db: DB, provider: MarketData) -> int:
    """24 hours after a coin joined the list: was its price higher or lower?"""
    now = pd.Timestamp.now(tz="UTC")
    due = (now - pd.Timedelta(hours=config.HOT_SCORE_AFTER_HOURS)).isoformat()
    done = 0
    for p in db.select("hot_picks", {"scored_at": "is.null", "listed_at": f"lte.{due}"},
                       order="listed_at.asc", limit=50):
        at = pd.Timestamp(p["listed_at"]) + pd.Timedelta(hours=config.HOT_SCORE_AFTER_HOURS)
        try:
            after = provider.price_at(p["symbol"], at)
        except Exception:
            after = None
        if after is None:
            if now - at > pd.Timedelta(days=7):   # the coin is gone: stop trying
                db.update("hot_picks", {"id": f"eq.{p['id']}"}, {"scored_at": now_iso()})
            continue
        db.update("hot_picks", {"id": f"eq.{p['id']}"},
                  {"price_after": after, "change_after": after / p["price"] - 1, "scored_at": now_iso()})
        done += 1
    return done
