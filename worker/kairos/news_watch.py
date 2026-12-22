"""Hourly news watch for coins in open trades (warning only: it never sells).

The 4-hour checks read the news, but big news can land in between. Every hour
this reads new headlines about each coin that has an open trade (yours or
Kairos's), lets the AI score them, and saves them. Code decides which scores
are big enough to warn about; the dashboard shows those. Nothing here buys,
sells or changes a trade.
"""

from __future__ import annotations

import pandas as pd

from kairos import ai, config
from kairos.news import fetch_news, mentions
from kairos.news.dedupe import dedupe

HOUR = pd.Timedelta(hours=1)


def level_for(rating: dict) -> str | None:
    """'bad', 'good' or 'big' for news worth a warning, else None."""
    if (rating.get("importance") or 0) < config.NEWS_WATCH_MIN_IMPORTANCE:
        return None
    s = rating.get("sentiment")
    s = 0.0 if s is None else float(s)
    if s <= config.NEWS_WATCH_BAD:
        return "bad"
    if s >= config.NEWS_WATCH_GOOD:
        return "good"
    return "big"


def watch(db, now: pd.Timestamp | None = None, fetch=fetch_news, rate=ai.rate_headlines) -> dict:
    """Read, score and save new headlines for coins in open trades. Returns counts only
    (the run log is public on GitHub: no coins, headlines or prices go in it)."""
    now = now or pd.Timestamp.now(tz="UTC")
    out = {"coins": 0, "new": 0, "alerts": 0, "failed": 0}
    open_trades = db.select("paper_trades", {"status": "eq.open"}, select="symbol,opened_at")
    # News from before the first open trade on a coin was bought is old news for that trade
    bought: dict[str, pd.Timestamp] = {}
    for t in open_trades:
        at = pd.Timestamp(t["opened_at"])
        bought[t["symbol"]] = min(bought.get(t["symbol"], at), at)
    out["coins"] = len(bought)
    if not bought:
        return out

    fresh_from = now - config.NEWS_WATCH_FRESH_HOURS * HOUR
    found: list[dict] = []
    for symbol in sorted(bought):
        try:
            items = fetch(symbol)
        except Exception:
            out["failed"] += 1
            continue
        start = max(fresh_from, bought[symbol])
        mine = [it for it in items if it.get("title") and it.get("published_at")
                and pd.Timestamp(it["published_at"]) > start and mentions(it["title"], symbol)]
        mine.sort(key=lambda it: it["published_at"], reverse=True)   # dedupe keeps the newest copy
        found += [{**it, "symbol": symbol} for it in dedupe(mine)]
    if not found:
        return out

    symbols = ",".join(sorted({f["symbol"] for f in found}))
    seen = {(r["symbol"], r["title"]) for r in db.select(
        "watched_news",
        {"symbol": f"in.({symbols})", "published_at": f"gte.{(fresh_from - HOUR).isoformat()}"},
        select="symbol,title")}
    new = [f for f in found if (f["symbol"], f["title"].strip()) not in seen]
    new.sort(key=lambda f: f["published_at"], reverse=True)
    new = new[: config.NEWS_WATCH_MAX_HEADLINES]
    if not new:
        return out

    asks = [{"id": f"w{i}", "coin": f["symbol"].removesuffix("USDT"), "title": f["title"], "source": f.get("source")}
            for i, f in enumerate(new, 1)]
    ratings = rate(asks)
    if ratings is None:   # AI down or out of free requests: try again next hour
        out["ai_failed"] = True
        return out

    rows = []
    for ask, f in zip(asks, new):
        r = ratings.get(ask["id"])
        if not r:
            continue   # the AI skipped it: asked again next hour
        lvl = level_for(r)
        rows.append({"symbol": f["symbol"], "title": f["title"].strip(), "url": f.get("url") or None,
                     "source": f.get("source"), "published_at": f["published_at"],
                     "sentiment": r.get("sentiment"), "importance": r.get("importance"),
                     "type": r.get("type"), "level": lvl})
        out["alerts"] += lvl is not None
    if rows:
        db.insert("watched_news", rows, upsert=True, on_conflict="owner_id,symbol,title")
    out["new"] = len(rows)
    return out
