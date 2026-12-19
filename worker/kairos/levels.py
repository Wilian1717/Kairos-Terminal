"""ATR, swing points, support/resistance, stop loss and take-profits (spec 6.6).

Used by the features (distance to support/resistance), by the backtest and by
the live report, so all three always draw levels the same way.
"""

from __future__ import annotations

import math

import numpy as np
import pandas as pd

from kairos import config


def atr(df: pd.DataFrame, period: int = config.ATR_PERIOD) -> pd.Series:
    """Average True Range with Wilder smoothing. Only uses past candles."""
    prev_close = df["close"].shift(1)
    true_range = pd.concat([
        df["high"] - df["low"],
        (df["high"] - prev_close).abs(),
        (df["low"] - prev_close).abs(),
    ], axis=1).max(axis=1)
    return true_range.ewm(alpha=1 / period, adjust=False, min_periods=period).mean()


def swing_flags(high: np.ndarray, low: np.ndarray, side: int = config.FRACTAL_SIDE):
    """5-bar fractals: a high above the 2 candles on each side (same for lows).

    Careful: a swing at candle i is only *known* at candle i + side, because
    we need the candles after it. Callers must only use swings with
    index <= t - side when standing at candle t.
    """
    n = len(high)
    is_hi = np.zeros(n, dtype=bool)
    is_lo = np.zeros(n, dtype=bool)
    if n < 2 * side + 1:
        return is_hi, is_lo
    c_hi, c_lo = high[side:n - side], low[side:n - side]
    hi_ok = np.ones(n - 2 * side, dtype=bool)
    lo_ok = np.ones(n - 2 * side, dtype=bool)
    for k in range(1, side + 1):
        hi_ok &= (c_hi > high[side - k:n - side - k]) & (c_hi > high[side + k:n - side + k])
        lo_ok &= (c_lo < low[side - k:n - side - k]) & (c_lo < low[side + k:n - side + k])
    is_hi[side:n - side] = hi_ok
    is_lo[side:n - side] = lo_ok
    return is_hi, is_lo


def cluster_levels(prices, tol: float, min_touches: int = config.CLUSTER_MIN_TOUCHES) -> list[tuple[float, int]]:
    """Group swing prices that sit within `tol` of each other.

    Each cluster starts at its lowest price and takes every price up to
    `tol` above it, so a cluster is never wider than `tol`. Clusters touched
    fewer than `min_touches` times are dropped. Returns (level, touches).
    """
    p = sorted(prices)
    out: list[tuple[float, int]] = []
    start = 0
    for i in range(1, len(p) + 1):
        if i == len(p) or p[i] - p[start] > tol:
            members = p[start:i]
            if len(members) >= min_touches:
                out.append((sum(members) / len(members), len(members)))
            start = i
    return out


def _window_swings(df: pd.DataFrame, lookback: int = config.SWING_LOOKBACK):
    """Confirmed swing highs and lows in the last `lookback` candles of df."""
    high, low = df["high"].to_numpy(), df["low"].to_numpy()
    is_hi, is_lo = swing_flags(high, low)
    start = max(0, len(df) - lookback)
    # swing_flags already leaves the last `side` candles unconfirmed (False)
    return high[start:][is_hi[start:]], low[start:][is_lo[start:]]


def support_resistance(df: pd.DataFrame, atr_now: float, close_now: float):
    """All support (below price) and resistance (above price) levels.

    Supports are sorted nearest first (highest first), resistances nearest
    first (lowest first). Each item is (price, touches).
    """
    highs, lows = _window_swings(df)
    levels = cluster_levels(np.concatenate([highs, lows]).tolist(), config.CLUSTER_ATR * atr_now)
    supports = sorted([lv for lv in levels if lv[0] < close_now], key=lambda x: -x[0])
    resistances = sorted([lv for lv in levels if lv[0] > close_now], key=lambda x: x[0])
    return supports, resistances


def sr_distance_features(df: pd.DataFrame, atr_series: pd.Series) -> tuple[np.ndarray, np.ndarray]:
    """For every candle t: distance to the nearest support and resistance, in ATR.

    Only swings confirmed by candle t are used, so no future data leaks in.
    NaN when there is no level on that side.
    """
    high, low, close = df["high"].to_numpy(), df["low"].to_numpy(), df["close"].to_numpy()
    atr_arr = atr_series.to_numpy()
    n = len(df)
    side, lookback = config.FRACTAL_SIDE, config.SWING_LOOKBACK
    is_hi, is_lo = swing_flags(high, low, side)
    idx = np.concatenate([np.flatnonzero(is_hi), np.flatnonzero(is_lo)])
    px = np.concatenate([high[is_hi], low[is_lo]])
    order = np.argsort(idx, kind="stable")
    idx, px = idx[order], px[order]

    dist_sup = np.full(n, np.nan)
    dist_res = np.full(n, np.nan)
    for t in range(n):
        a = atr_arr[t]
        if not a > 0:  # also catches NaN during the ATR warm-up
            continue
        lo_i = np.searchsorted(idx, t - lookback + 1, "left")
        hi_i = np.searchsorted(idx, t - side, "right")  # swings known at t
        if hi_i - lo_i < config.CLUSTER_MIN_TOUCHES:
            continue
        c = close[t]
        best_sup, best_res = -math.inf, math.inf
        for level, _ in cluster_levels(px[lo_i:hi_i].tolist(), config.CLUSTER_ATR * a):
            if level < c:
                best_sup = max(best_sup, level)
            elif level > c:
                best_res = min(best_res, level)
        if best_sup > -math.inf:
            dist_sup[t] = (c - best_sup) / a
        if best_res < math.inf:
            dist_res[t] = (best_res - c) / a
    return dist_sup, dist_res


def stop_and_tps(entry: float, atr_now: float, swing_lows: list[float],
                 resistances: list[float]) -> tuple[float, list[float]]:
    """Stop loss and TP1 to TP5 for a PUMP call (spec 6.6)."""
    lows_below = [x for x in swing_lows if x < entry]
    stop = entry - config.STOP_FALLBACK_ATR * atr_now
    if lows_below:
        candidate = max(lows_below) - config.STOP_BUFFER_ATR * atr_now
        dist = entry - candidate
        # A stop that is too tight gets hit by noise, too wide risks too much: use the fallback
        if config.STOP_MIN_ATR * atr_now <= dist <= config.STOP_MAX_ATR * atr_now:
            stop = candidate
    r = entry - stop

    tps: list[float] = []
    prev = entry
    for mult in config.TP_R_MULTIPLES:
        tp = entry + mult * r
        snapped = tp
        # A resistance just below the TP often stops price: take profit just under it
        near = [x for x in resistances if tp - config.TP_SNAP_ATR * atr_now <= x <= tp]
        if near:
            snapped = min(near) - config.TP_SNAP_OFFSET_ATR * atr_now
        if snapped <= prev:  # keep TPs above the entry and strictly increasing
            snapped = tp
        tps.append(snapped)
        prev = snapped
    return stop, tps


def position_size(balance: float, risk_pct: float, entry: float, stop: float,
                  max_pct: float = config.MAX_POSITION_PCT) -> dict:
    """How much to buy so that hitting the stop loses `risk_pct` of the balance (6.8).

    Example: Rp 10,000,000 x 1% = Rp 100,000 at risk. A stop 3.5% below the
    entry gives a position of 100,000 / 0.035 = Rp 2,857,143.
    """
    risk_amount = balance * risk_pct
    stop_dist = (entry - stop) / entry
    position = risk_amount / stop_dist
    capped = position > balance * max_pct
    if capped:  # spot only, no leverage
        position = balance * max_pct
    return {
        "risk_amount": risk_amount,
        "position_value": position,
        "size_pct": position / balance,
        "stop_dist_pct": stop_dist,
        "capped": capped,
    }
