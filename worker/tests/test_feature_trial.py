"""The fixed rule for trying new information in the exam."""

import numpy as np
import pandas as pd
import pytest

from kairos.feature_trial import judge, scores, summary, to_markdown

MONTHS = pd.period_range("2024-01", periods=10, freq="M")
EVEN = {"expectancy_r": 0.0, "total_return": 0.0}


def result(ll: float, by_month: list[float], auc: float = 0.6, first: float | None = None, second: float | None = None):
    return {"log_loss": ll, "first_half": first if first is not None else ll,
            "second_half": second if second is not None else ll, "auc_up": auc, "auc_down": 0.6,
            "by_month": pd.Series(by_month, index=MONTHS)}


BASE = result(0.90, [0.90] * 10)


def test_better_everywhere_passes():
    passed, why = judge(BASE, result(0.89, [0.89] * 7 + [0.91] * 3), EVEN, EVEN)
    assert passed and all(w.startswith("pass") for w in why)


def test_better_in_too_few_months_fails():
    passed, _ = judge(BASE, result(0.89, [0.85] * 5 + [0.91] * 5), EVEN, EVEN)
    assert not passed  # lower on average, but only thanks to 5 of 10 months


def test_one_half_worse_fails():
    passed, _ = judge(BASE, result(0.89, [0.89] * 10, second=0.91), EVEN, EVEN)
    assert not passed


def test_worse_ranking_fails():
    passed, _ = judge(BASE, result(0.89, [0.89] * 10, auc=0.597), EVEN, EVEN)
    assert not passed


def test_clearly_worse_trades_veto():
    worse = {"expectancy_r": -0.2, "total_return": -0.05}
    passed, why = judge(BASE, result(0.89, [0.89] * 10), EVEN, worse)
    assert not passed and why[-1].startswith("FAIL")
    # A little worse is only noise with this few trades: no veto
    assert judge(BASE, result(0.89, [0.89] * 10), EVEN, {"expectancy_r": -0.1, "total_return": -0.05})[0]


def test_scores_summary_and_report():
    times = pd.date_range("2024-01-01", periods=90, freq="D", tz="UTC")
    idx = pd.MultiIndex.from_product([times, ["BTCUSDT"]], names=["time", "symbol"])
    data = pd.DataFrame({"label": np.tile([-1.0, 0.0, 1.0], 30)}, index=idx)
    preds = pd.DataFrame({"p_down": 0.2, "p_none": 0.5, "p_up": 0.3}, index=idx)
    sc = scores(data, preds)
    s = summary(sc, pd.Period("2024-02", "M"))
    assert s["log_loss"] == pytest.approx(-(np.log(0.2) + np.log(0.5) + np.log(0.3)) / 3)
    assert s["auc_up"] == pytest.approx(0.5)  # the same guess every time ranks nothing
    s.update({"name": "normal information", "trades": {"trades": 3, "win_rate": 0.5, "expectancy_r": 0.1,
              "total_return": 0.01}, "split": pd.Period("2024-02", "M"), "months": 3, "rows": 90})
    md = to_markdown([s], {}, {"fng": 0.99}, [], "No idea passed.")
    assert "| normal information |" in md and "Adopted: nothing" in md
