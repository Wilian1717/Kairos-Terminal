"""Stop, TP, snapping and position size rules (spec 6.6 and 6.8)."""

import numpy as np
import pytest

from kairos.levels import cluster_levels, position_size, stop_and_tps, swing_flags

ATR = 3.5 / 1.5  # makes the 1.5 x ATR fallback stop land exactly at 96.5


def test_spec_tp_example():
    # Spec 6.6: entry 100, stop 96.5 gives TP1 103.5, TP2 105.25, TP3 107, TP4 110.5, TP5 114
    stop, tps = stop_and_tps(100.0, ATR, swing_lows=[], resistances=[])
    assert stop == pytest.approx(96.5)
    assert tps == pytest.approx([103.5, 105.25, 107.0, 110.5, 114.0])


def test_stop_below_nearest_swing_low():
    stop, _ = stop_and_tps(100.0, 2.0, swing_lows=[95.0, 97.0], resistances=[])
    assert stop == pytest.approx(97.0 - 0.2 * 2.0)  # nearest low under entry, minus 0.2 ATR


def test_stop_too_tight_uses_fallback():
    stop, _ = stop_and_tps(100.0, 2.0, swing_lows=[99.5], resistances=[])
    assert stop == pytest.approx(97.0)  # 0.9 from entry is < 1 ATR -> entry - 1.5 ATR


def test_stop_too_wide_uses_fallback():
    stop, _ = stop_and_tps(100.0, 2.0, swing_lows=[90.0], resistances=[])
    assert stop == pytest.approx(97.0)  # 10.4 from entry is > 3 ATR


def test_swing_lows_above_entry_are_ignored():
    stop, _ = stop_and_tps(100.0, 2.0, swing_lows=[101.0], resistances=[])
    assert stop == pytest.approx(97.0)


def test_tp_snaps_under_resistance():
    _, tps = stop_and_tps(100.0, ATR, swing_lows=[], resistances=[103.3])
    assert tps[0] == pytest.approx(103.3 - 0.05 * ATR)  # moved just under the resistance
    assert tps[1:] == pytest.approx([105.25, 107.0, 110.5, 114.0])


def test_resistance_far_below_tp_does_not_snap():
    _, tps = stop_and_tps(100.0, ATR, swing_lows=[], resistances=[102.0])
    assert tps[0] == pytest.approx(103.5)


def test_tps_stay_increasing_with_many_resistances():
    res = list(np.arange(100.5, 116, 0.25))
    _, tps = stop_and_tps(100.0, ATR, swing_lows=[], resistances=res)
    assert all(b > a for a, b in zip([100.0] + tps, tps))


def test_position_size_spec_example():
    # Rp 10,000,000 x 1% = Rp 100,000 at risk; stop 3.5% below -> Rp 2,857,143
    s = position_size(10_000_000, 0.01, 100.0, 96.5)
    assert s["risk_amount"] == pytest.approx(100_000)
    assert round(s["position_value"]) == 2_857_143
    assert not s["capped"]


def test_position_size_capped_without_leverage():
    s = position_size(1000, 0.01, 100.0, 99.5)  # 0.5% stop would need 200% of the balance
    assert s["capped"]
    assert s["position_value"] == pytest.approx(1000)


def test_cluster_levels_needs_two_touches():
    levels = cluster_levels([100.0, 100.2, 105.0, 110.0, 110.3, 110.4], tol=0.5)
    assert [n for _, n in levels] == [2, 3]
    assert levels[0][0] == pytest.approx(100.1)


def test_swing_flags_5_bar_fractal():
    high = np.array([1, 2, 5, 2, 1, 1, 1], dtype=float)
    low = np.array([5, 4, 3, 4, 1, 4, 5], dtype=float)
    is_hi, is_lo = swing_flags(high, low)
    assert is_hi.tolist() == [False, False, True, False, False, False, False]
    assert is_lo.tolist() == [False, False, False, False, True, False, False]
