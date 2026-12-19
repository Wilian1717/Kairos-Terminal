"""Triple-barrier labels (spec 6.3): what happened AFTER each candle.

Labels look into the future on purpose: they are the answers the model
learns from. They are never used as model inputs.
"""

from __future__ import annotations

import numpy as np

UP, NONE, DOWN = 1, 0, -1


def triple_barrier(high: np.ndarray, low: np.ndarray, close: np.ndarray, atr: np.ndarray,
                   horizon_bars: int, mult: float) -> np.ndarray:
    """For each candle t: did price hit entry + R before entry - R within the horizon?

    R = mult x ATR at t, entry = close at t. If one candle touches both
    barriers we count it as DOWN, because we can't know which came first and
    it's safer to assume the bad one. Returns 1 (up), -1 (down), 0 (none) or
    NaN when there aren't enough future candles yet.
    """
    n = len(close)
    out = np.full(n, np.nan)
    up_level = close + mult * atr
    dn_level = close - mult * atr
    decided = np.zeros(n, dtype=bool)
    for k in range(1, horizon_bars + 1):
        if k >= n:
            break  # no candles that far ahead
        fut_hi = np.full(n, np.nan)
        fut_lo = np.full(n, np.nan)
        fut_hi[:n - k] = high[k:]
        fut_lo[:n - k] = low[k:]
        hit_dn = fut_lo <= dn_level
        hit_up = fut_hi >= up_level
        new_dn = ~decided & hit_dn               # down wins ties (same candle)
        new_up = ~decided & hit_up & ~hit_dn
        out[new_dn] = DOWN
        out[new_up] = UP
        decided |= new_dn | new_up
    # Neither barrier hit: NONE, but only if the full horizon is in the data
    complete = np.arange(n) < n - horizon_bars
    out[~decided & complete] = NONE
    out[np.isnan(atr)] = np.nan
    return out
