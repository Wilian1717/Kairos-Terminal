"""Results numbers that must stay right when your trades have fewer targets."""

import pytest

from kairos.performance import tp_hit_rates


def test_hit_rates_count_only_trades_that_had_the_target():
    hits = [[True, True, False, False, False], [True, False], [False]]
    rates = tp_hit_rates(hits)
    assert rates[0] == pytest.approx(2 / 3)   # all 3 trades had target 1
    assert rates[1] == pytest.approx(1 / 2)   # only 2 trades had target 2
    assert rates[2] == 0.0                    # only the first trade had target 3


def test_no_trades_no_rates():
    assert tp_hit_rates([]) == []


def test_patterns_handle_trades_without_a_kairos_report():
    import pandas as pd

    from kairos.performance import patterns

    t = {"symbol": "SOLUSDT", "opened_at": pd.Timestamp("2026-12-20 03:00", tz="UTC"),
         "closed_at": pd.Timestamp("2026-12-20 09:00", tz="UTC"), "r_multiple": 0.5, "pnl_pct": 0.01,
         "size_frac": 0.1, "confidence": None, "setup": None, "btc_mood": None, "big_news": False}
    p = patterns([t])
    assert list(p["by_setup"]) == ["other"] and list(p["by_btc_mood"]) == ["sideways"]
    assert list(p["by_confidence"]) == ["other"]
