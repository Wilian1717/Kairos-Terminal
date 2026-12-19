"""Paper trading rules (spec 8): partial exits, break-even, stop, time stop, fees."""

import pandas as pd
import pytest

from kairos.trading import pause_until, simulate_trade

T0 = pd.Timestamp("2026-01-01 00:00", tz="UTC")
TPS = [103.5, 105.25, 107.0, 110.5, 114.0]


def candles(rows):
    """rows: list of (high, low) or (open, high, low, close)."""
    data = []
    for r in rows:
        if len(r) == 2:
            h, lo = r
            data.append((100.0, h, lo, (h + lo) / 2))
        else:
            data.append(r)
    idx = pd.date_range(T0, periods=len(rows), freq="1h")
    return pd.DataFrame(data, columns=["open", "high", "low", "close"], index=idx)


def run(rows, fee=0.0, slip=0.0, **kw):
    return simulate_trade(T0, 100.0, 96.5, TPS, candles(rows), fee_rate=fee, slippage=slip, **kw)


def test_stop_loss_is_minus_one_r_without_costs():
    r = run([(101, 99), (100, 96)])
    assert r.status == "closed" and r.exit_reason == "stop"
    assert r.r_multiple == pytest.approx(-1.0)


def test_partial_exits_and_break_even():
    # TP1 hit, then price falls back to the entry
    r = run([(103.6, 100.5), (103, 99.9)])
    assert r.exit_reason == "breakeven"
    assert r.tp_hits == [True, False, False, False, False]
    # 30% sold at +1R, 70% at entry -> +0.3R
    assert r.r_multiple == pytest.approx(0.3)


def test_all_tps_hit():
    r = run([(104, 101), (106, 103.6), (115, 106)])
    assert r.exit_reason == "tp5" and all(r.tp_hits)
    expected = 0.30 * 1 + 0.25 * 1.5 + 0.20 * 2 + 0.15 * 3 + 0.10 * 4
    assert r.r_multiple == pytest.approx(expected)


def test_same_candle_stop_and_tp_counts_stop_first():
    r = run([(104, 96)])
    assert r.exit_reason == "stop" and r.tp_hits[0] is False


def test_time_stop_after_72_hours():
    r = run([(101, 99.5)] * 80)
    assert r.exit_reason == "time"
    assert r.closed_at == T0 + pd.Timedelta(hours=72)


def test_trade_stays_open_without_enough_candles():
    r = run([(101, 99.5)] * 5)
    assert r.status == "open" and r.r_multiple is None


def test_fees_and_slippage_make_a_loss_bigger():
    no_cost = run([(100, 96)])
    with_cost = run([(100, 96)], fee=0.001, slip=0.0005)
    assert with_cost.r_multiple < no_cost.r_multiple
    # Entry cost 100*1.0005*1.001, exit 96.5*0.9995*0.999 -> about -1.086R
    entry_cost = 100 * 1.0005 * 1.001
    exit_value = 96.5 * 0.9995 * 0.999
    assert with_cost.r_multiple == pytest.approx((exit_value - entry_cost) / 3.5)
    assert len(with_cost.fills) == 2


def test_gap_below_stop_fills_at_open():
    r = run([(95, 96, 94, 95)])
    assert r.exit_reason == "stop"
    assert r.fills[-1]["price"] == pytest.approx(95.0)


def test_pause_after_three_losses_in_a_row():
    t = [T0 + pd.Timedelta(hours=h) for h in range(5)]
    assert pause_until([(t[0], -1), (t[1], -1)]) is None
    until = pause_until([(t[0], -1), (t[1], -1), (t[2], -1)])
    assert until == t[2] + pd.Timedelta(hours=48)


def test_win_resets_the_losing_streak():
    t = [T0 + pd.Timedelta(hours=h) for h in range(5)]
    assert pause_until([(t[0], -1), (t[1], -1), (t[2], 0.5), (t[3], -1)]) is None
