"""Triple-barrier labels (spec 6.3)."""

import numpy as np

from kairos.labels import DOWN, NONE, UP, triple_barrier


def label(highs, lows, horizon=3, atr=1.0, entry=100.0):
    # candle 0 is the entry candle (close = entry), the rest is the future
    high = np.array([entry] + highs, dtype=float)
    low = np.array([entry] + lows, dtype=float)
    close = np.full(len(high), entry)
    return triple_barrier(high, low, close, np.full(len(high), atr), horizon, mult=1.5)[0]


def test_up_when_upper_barrier_first():
    assert label([100.5, 101.6, 100.0], [99.9, 99.5, 98.0]) == UP


def test_down_when_lower_barrier_first():
    assert label([100.2, 102.0, 100.0], [98.4, 99.5, 99.0]) == DOWN


def test_same_candle_counts_as_down():
    assert label([101.6, 100, 100], [98.4, 100, 100]) == DOWN


def test_none_when_no_barrier_hit():
    assert label([101.0, 101.2, 101.4], [99.0, 98.8, 98.6]) == NONE


def test_barrier_after_horizon_is_ignored():
    assert label([100.5, 100.5, 100.5, 105.0], [99.5, 99.5, 99.5, 99.5], horizon=3) == NONE


def test_nan_when_future_is_missing():
    high = np.array([100, 100.5], dtype=float)
    out = triple_barrier(high, high - 1, np.full(2, 100.0), np.ones(2), 3, 1.5)
    assert np.isnan(out[0]) and np.isnan(out[1])
