"""Safety checks (spec 6.9). Small on purpose: each rule is one function."""

from __future__ import annotations

import re

import pandas as pd

from kairos import config
from kairos.trading import pause_until


def valid_symbol(symbol: str) -> bool:
    return bool(re.fullmatch(config.SYMBOL_PATTERN, symbol or ""))


def is_liquid(quote_volume_24h: float) -> bool:
    """Big coins only: small coins are easy to push around."""
    return quote_volume_24h >= config.MIN_QUOTE_VOLUME_USD


def paused_until(closed_trades: list[dict], limit: int, hours: int) -> pd.Timestamp | None:
    """When the loss-limit pause ends (or None). closed_trades need closed_at and r_multiple."""
    rows = sorted(((pd.Timestamp(t["closed_at"]), float(t["r_multiple"])) for t in closed_trades
                   if t.get("r_multiple") is not None), key=lambda x: x[0])
    return pause_until(rows, limit, hours)


def is_paused(until, now: pd.Timestamp | None = None) -> bool:
    if until is None:
        return False
    now = now or pd.Timestamp.now(tz="UTC")
    return now < pd.Timestamp(until)


def can_open(symbol: str, open_trades: list[dict]) -> bool:
    """Max one open paper trade per coin."""
    return not any(t["symbol"] == symbol for t in open_trades)


def available_size(open_trades: list[dict]) -> float:
    """Share of the balance not already in open trades (spot: no leverage)."""
    used = sum(float(t.get("size_pct") or 0) for t in open_trades)
    return max(0.0, config.MAX_POSITION_PCT - used)


def news_brake(call: str, symbol: str, news: list[dict], ratings: dict,
               now: pd.Timestamp | None = None) -> dict | None:
    """Big bad news about this coin in the last day: don't buy.

    Only turns a PUMP into SKIP, never the other way. `ratings` are the AI's
    headline tags ({id: {sentiment, importance, type}}). Returns the headline
    that pulled the brake, or None.
    """
    from kairos.news import mentions   # here, so safety.py stays light for the backtest

    if call != "PUMP":
        return None
    now = now or pd.Timestamp.now(tz="UTC")
    for n in news:
        r = ratings.get(n.get("id"), {})
        sentiment, importance = r.get("sentiment"), r.get("importance") or 0
        if sentiment is None or not n.get("published_at"):
            continue
        fresh = now - pd.Timestamp(n["published_at"]) <= pd.Timedelta(hours=config.NEWS_BRAKE_HOURS)
        if (fresh and importance >= config.NEWS_BRAKE_MIN_IMPORTANCE
                and sentiment <= config.NEWS_BRAKE_MAX_SENTIMENT
                and r.get("type") in config.NEWS_BRAKE_TYPES
                and mentions(n.get("title", ""), symbol)):
            return {"title": n["title"], "url": n.get("url"), "source": n.get("source"),
                    "published_at": n["published_at"], "sentiment": sentiment,
                    "importance": importance, "type": r.get("type")}
    return None
