"""Download and cache candle history (spec section 5).

Finished months come from Binance's monthly zip files and are cached on disk,
so each month is downloaded only once. The current month has no zip yet, so
it is filled from the live API.
"""

from __future__ import annotations

import pandas as pd

from kairos import config
from kairos.data.market import MarketData, get_provider

OHLCV = ["open", "high", "low", "close", "volume", "quote_volume", "taker_buy_volume"]
INTERVAL_HOURS = {"1h": 1, "4h": 4}


def _month(ts: pd.Timestamp) -> pd.Period:
    """Calendar month of a UTC time (periods have no timezone, so drop it first)."""
    return ts.tz_convert("UTC").tz_localize(None).to_period("M")


def _months(start: str, end: pd.Timestamp) -> list[pd.Period]:
    return list(pd.period_range(pd.Period(start, "M"), _month(end), freq="M"))


def load_1h(symbol: str, start: str = config.HISTORY_START,
            provider: MarketData | None = None, refresh_recent: bool = True) -> pd.DataFrame:
    """All closed 1h candles for a symbol from `start` until now."""
    provider = provider or get_provider()
    now = pd.Timestamp.now(tz="UTC")
    folder = config.CACHE_DIR / symbol / "1h"
    folder.mkdir(parents=True, exist_ok=True)

    frames = []
    for month in _months(start, now):
        if month == _month(now):
            break  # current month: no zip yet, filled from the API below
        path = folder / f"{month}.pkl"
        if path.exists():
            cached = pd.read_pickle(path)
            if set(OHLCV) <= set(cached.columns):
                frames.append(cached)
                continue
            # Saved before a column was added (like taker_buy_volume): download it again
        df = provider.history_month(symbol, "1h", month.year, month.month)
        if df is None or df.empty:
            continue  # coin not listed yet, or zip not published yet
        df = df[OHLCV]
        df.to_pickle(path)
        frames.append(df)

    history = pd.concat(frames) if frames else pd.DataFrame(columns=OHLCV)
    if refresh_recent:
        # Fill from the end of the cached months up to the last closed candle
        since = history.index[-1] + pd.Timedelta(hours=1) if len(history) else pd.Timestamp(start, tz="UTC")
        recent = provider.klines_since(symbol, "1h", since)
        if len(recent):
            history = pd.concat([history, recent.reindex(columns=OHLCV)])
    history = history[~history.index.duplicated(keep="last")].sort_index()
    return history.astype(float)


def resample(df_1h: pd.DataFrame, interval: str, offset_hours: int = 0) -> pd.DataFrame:
    """Build bigger candles (like 4h) from 1h candles.

    Buckets start at 00:00 UTC like Binance's own 4h candles. A bucket with a
    missing hour is dropped instead of being half-built.
    offset_hours=1 shifts the buckets to start at 01:00, 05:00, 09:00 and so on:
    "rolling" 4h candles, used to test a Kairos that checks every hour.
    """
    hours = INTERVAL_HOURS[interval]
    if hours == 1:
        return df_1h
    rule = f"{hours}h"
    grouped = df_1h.resample(rule, label="left", closed="left", offset=pd.Timedelta(hours=offset_hours))
    out = grouped.agg({"open": "first", "high": "max", "low": "min", "close": "last",
                       "volume": "sum", "quote_volume": "sum"})
    if "taker_buy_volume" in df_1h.columns:
        # min_count: a bucket with a missing hour stays empty instead of a too-small sum
        out["taker_buy_volume"] = grouped["taker_buy_volume"].sum(min_count=hours)
    counts = grouped["close"].count()
    return out[counts == hours].dropna(subset=["open", "high", "low", "close"])
