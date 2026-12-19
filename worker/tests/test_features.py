"""No lookahead: features at time t must not change when future candles change (spec 7)."""

import numpy as np
import pandas as pd
import pytest

from kairos.features import compute_features, feature_names
from kairos.report import confidence, decide_call


def random_candles(n=900, seed=1, start_price=100.0):
    rng = np.random.default_rng(seed)
    close = start_price * np.exp(np.cumsum(rng.normal(0, 0.01, n)))
    open_ = np.r_[close[0], close[:-1]]
    spread = np.abs(rng.normal(0, 0.006, n)) * close
    high = np.maximum(open_, close) + spread
    low = np.minimum(open_, close) - spread
    vol = rng.lognormal(10, 0.5, n)
    idx = pd.date_range("2025-01-01", periods=n, freq="1h", tz="UTC")
    return pd.DataFrame({"open": open_, "high": high, "low": low, "close": close,
                         "volume": vol, "quote_volume": vol * close}, index=idx)


@pytest.mark.parametrize("cut", [400, 650, 899])
def test_features_do_not_use_future_data(cut):
    coin = random_candles(seed=1)
    btc = random_candles(seed=2, start_price=50_000)
    cols = feature_names("1h")
    full = compute_features(coin, "1h", "SOLUSDT", btc)[cols]
    # Same history, but the future is replaced by wild made-up candles
    fake_future = random_candles(seed=99, start_price=500)
    coin2 = pd.concat([coin.iloc[:cut + 1], fake_future.iloc[cut + 1:].set_axis(coin.index[cut + 1:])])
    btc2 = pd.concat([btc.iloc[:cut + 1], fake_future.iloc[cut + 1:].set_axis(btc.index[cut + 1:])])
    changed = compute_features(coin2, "1h", "SOLUSDT", btc2)[cols]
    a = full.iloc[:cut + 1].to_numpy(dtype=float)
    b = changed.iloc[:cut + 1].to_numpy(dtype=float)
    assert np.allclose(a, b, equal_nan=True), "a feature changed when only the future changed"


def test_features_exist_after_warmup():
    f = compute_features(random_candles(), "1h", "BTCUSDT")
    last = f[feature_names("1h")].iloc[-1]
    assert last.drop(["dist_support", "dist_resistance"]).notna().all()


def test_call_thresholds():
    assert decide_call(0.60, 0.20) == "PUMP"
    assert decide_call(0.60, 0.50) == "SKIP"   # not enough margin
    assert decide_call(0.50, 0.10) == "SKIP"   # not confident enough
    assert decide_call(0.15, 0.58) == "DUMP"
    assert confidence("PUMP", 0.6, 0.2) == 0.6
