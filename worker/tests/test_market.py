"""Offline tests for the market data parser (no network)."""

import pandas as pd

from kairos.data.market import _frame


def _row(open_ts: int, close_ts: int) -> list:
    return [open_ts, "100", "110", "90", "105", "12.5", close_ts, "1300"]


def test_millisecond_and_microsecond_timestamps_match():
    # Same candle (2025-01-01 00:00 UTC), once in ms (old files) and once in us (2025+ files)
    ms = _frame([_row(1735689600000, 1735693199999)])
    us = _frame([_row(1735689600000000, 1735693199999999)])
    expected = pd.Timestamp("2025-01-01 00:00", tz="UTC")
    assert ms.index[0] == expected
    assert us.index[0] == expected


def test_prices_are_floats():
    df = _frame([_row(1735689600000, 1735693199999)])
    assert df["close"].iloc[0] == 105.0
    assert df["quote_volume"].iloc[0] == 1300.0
