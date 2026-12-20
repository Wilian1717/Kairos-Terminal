"""Model features (spec 6.2). Every value at candle t uses only candles <= t.

tests/test_features.py checks this: it cuts off the future and makes sure
no feature value changes.
"""

from __future__ import annotations

import numpy as np
import pandas as pd

from kairos import config
from kairos.data.history import INTERVAL_HOURS
from kairos.levels import atr, sr_distance_features

RETURN_HOURS = [1, 4, 12, 24, 72]

# Extra information being tried in the exam (kairos/feature_trial.py). A group
# is only added to feature_names() after it passes the exam's fixed rule.
TAKER_FEATURES = ["buy_share_4h", "buy_share_24h"]      # buyers vs sellers
MARKET_FEATURES = ["mkt_above_ema50", "mkt_ret_24h"]   # whole-market mood
FNG_FEATURES = ["fng", "fng_chg_7d"]                   # Fear & Greed
TRIAL_GROUPS = {"buyers vs sellers": TAKER_FEATURES, "whole-market mood": MARKET_FEATURES,
                "fear and greed": FNG_FEATURES}
CONTEXT_FEATURES = MARKET_FEATURES + FNG_FEATURES       # these need extra downloads


def feature_names(interval: str) -> list[str]:
    bar = INTERVAL_HOURS[interval]
    names = [f"ret_{h}h" for h in RETURN_HOURS if h >= bar and h % bar == 0]
    names += ["rsi_14", "atr_pct", "bb_width", "dist_ema20", "dist_ema50", "dist_ema200",
              "ema50_slope", "vol_z_24h", "vol_z_72h", "btc_ret_4h", "btc_ret_24h",
              "btc_dist_ema200", "dist_support", "dist_resistance", "hour", "dow", "coin_id"]
    return names


def rsi(close: pd.Series, period: int = 14) -> pd.Series:
    """RSI with Wilder smoothing (the usual chart RSI)."""
    delta = close.diff()
    gain = delta.clip(lower=0).ewm(alpha=1 / period, adjust=False, min_periods=period).mean()
    loss = (-delta.clip(upper=0)).ewm(alpha=1 / period, adjust=False, min_periods=period).mean()
    rs = gain / loss.replace(0, np.nan)
    return (100 - 100 / (1 + rs)).fillna(100.0).where(gain.notna())


def ema(series: pd.Series, span: int) -> pd.Series:
    # adjust=False: each value depends only on the past, never on later candles
    return series.ewm(span=span, adjust=False, min_periods=span).mean()


def _bars(hours: int, interval: str) -> int:
    return max(1, hours // INTERVAL_HOURS[interval])


def btc_context(btc: pd.DataFrame, interval: str) -> pd.DataFrame:
    """BTC's own trend, used as market mood for every coin."""
    close = btc["close"]
    a = atr(btc)
    ema200 = ema(close, 200)
    return pd.DataFrame({
        "btc_ret_4h": close.pct_change(_bars(4, interval)),
        "btc_ret_24h": close.pct_change(_bars(24, interval)),
        "btc_dist_ema200": (close - ema200) / a,
        "btc_above_ema200": (close > ema200).astype(float).where(ema200.notna()),
    }, index=btc.index)


def market_mood(candles: dict[str, pd.DataFrame], interval: str) -> pd.DataFrame:
    """Whole-market mood at each candle, from the basket coins (config.MARKET_BASKET).

    mkt_above_ema50: share of the coins above their 50-candle average (in an uptrend).
    mkt_ret_24h: the middle coin's 24-hour move (the median, so one wild coin can't swing it).
    """
    above, ret = {}, {}
    for s, df in candles.items():
        if df is None or df.empty:
            continue
        close = df["close"]
        e50 = ema(close, 50)
        above[s] = (close > e50).astype(float).where(e50.notna())
        ret[s] = close.pct_change(_bars(24, interval))
    if not above:
        return pd.DataFrame(columns=MARKET_FEATURES, dtype=float)
    a, r = pd.DataFrame(above).sort_index(), pd.DataFrame(ret).sort_index()
    return pd.DataFrame({
        "mkt_above_ema50": a.mean(axis=1).where(a.notna().sum(axis=1) >= config.MARKET_MIN_COINS),
        "mkt_ret_24h": r.median(axis=1).where(r.notna().sum(axis=1) >= config.MARKET_MIN_COINS),
    })


def fng_features(fng: pd.Series | None, index: pd.DatetimeIndex, interval: str) -> pd.DataFrame:
    """The Fear & Greed number that was public when each candle closed (0-1), and its 7-day change."""
    out = pd.DataFrame(np.nan, index=index, columns=FNG_FEATURES)
    if fng is None or fng.empty or len(index) == 0:
        return out
    fng = fng[~fng.index.duplicated(keep="last")].sort_index()
    known = index + pd.Timedelta(hours=INTERVAL_HOURS[interval] - config.FNG_LAG_HOURS)
    now = fng.asof(known).to_numpy(dtype=float)
    week = fng.asof(known - pd.Timedelta(days=7)).to_numpy(dtype=float)
    stamp = pd.Series(fng.index, index=fng.index).asof(known)
    fresh = (known - pd.DatetimeIndex(stamp.to_numpy())) <= pd.Timedelta(days=config.FNG_MAX_AGE_DAYS)
    out["fng"] = np.where(fresh, now / 100, np.nan)
    out["fng_chg_7d"] = np.where(fresh, (now - week) / 100, np.nan)
    return out


def compute_features(df: pd.DataFrame, interval: str, symbol: str,
                     btc: pd.DataFrame | None = None, market: pd.DataFrame | None = None,
                     fng: pd.Series | None = None) -> pd.DataFrame:
    """Feature table for one coin. Also keeps a few helper columns (close, atr).

    market: market_mood() of the basket; fng: daily Fear & Greed values. Without
    them those columns are empty (LightGBM treats empty as "unknown").
    """
    close, volume = df["close"], df["volume"]
    a = atr(df)
    out = pd.DataFrame(index=df.index)
    bar = INTERVAL_HOURS[interval]
    for h in RETURN_HOURS:
        if h >= bar and h % bar == 0:
            out[f"ret_{h}h"] = close.pct_change(h // bar)

    out["rsi_14"] = rsi(close)
    out["atr_pct"] = a / close
    mid = close.rolling(20, min_periods=20).mean()
    std = close.rolling(20, min_periods=20).std(ddof=0)
    out["bb_width"] = (4 * std) / mid  # (upper - lower) / middle for 2 std bands

    ema20, ema50, ema200 = ema(close, 20), ema(close, 50), ema(close, 200)
    out["dist_ema20"] = (close - ema20) / a
    out["dist_ema50"] = (close - ema50) / a
    out["dist_ema200"] = (close - ema200) / a
    out["ema50_slope"] = (ema50 - ema50.shift(5)) / a

    # Volume is very skewed (a few huge candles), so compare log volume
    log_vol = np.log1p(volume)
    for hours in (24, 72):
        w = _bars(hours, interval)
        m = log_vol.rolling(w, min_periods=w).mean()
        s = log_vol.rolling(w, min_periods=w).std(ddof=0).replace(0, np.nan)
        out[f"vol_z_{hours}h"] = (log_vol - m) / s

    # Buyers vs sellers: the share of the volume bought at the sellers' price.
    # 0.5 = balanced, above = buyers pushed harder.
    if "taker_buy_volume" in df.columns:
        for hours in (4, 24):
            w = _bars(hours, interval)
            bought = df["taker_buy_volume"].rolling(w, min_periods=w).sum()
            out[f"buy_share_{hours}h"] = bought / volume.rolling(w, min_periods=w).sum().replace(0, np.nan)
    else:
        out[TAKER_FEATURES] = np.nan

    ctx = btc_context(btc if btc is not None else df, interval)
    out = out.join(ctx, how="left")
    if market is not None and len(market):
        out = out.join(market[MARKET_FEATURES], how="left")
    else:
        out[MARKET_FEATURES] = np.nan
    out[FNG_FEATURES] = fng_features(fng, df.index, interval).to_numpy()

    sup, res = sr_distance_features(df, a)
    out["dist_support"] = sup
    out["dist_resistance"] = res

    out["hour"] = df.index.hour
    out["dow"] = df.index.dayofweek
    out["coin_id"] = config.COIN_IDS.get(symbol, -1)  # -1 = coin the model never saw

    # Helper columns (not model inputs)
    out["close"] = close
    out["high"] = df["high"]
    out["low"] = df["low"]
    out["atr"] = a
    out["ema200"] = ema200
    out["prev_high_20"] = df["high"].rolling(20, min_periods=20).max().shift(1)  # for "breakout"
    out["move_4h_atr"] = (close - close.shift(_bars(4, interval))) / a          # for "late entry"
    out["quote_volume_24h"] = df["quote_volume"].rolling(_bars(24, interval), min_periods=1).sum()
    return out
