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
