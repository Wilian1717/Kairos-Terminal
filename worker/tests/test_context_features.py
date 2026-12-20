"""The extra information (buyers vs sellers, market mood, Fear & Greed) never peeks into the future."""

import numpy as np
import pandas as pd
import pytest

from kairos import config
from kairos.features import FNG_FEATURES, TAKER_FEATURES, compute_features, fng_features, market_mood


def candles(n=600, seed=1, price=100.0):
    rng = np.random.default_rng(seed)
    close = price * np.exp(np.cumsum(rng.normal(0, 0.01, n)))
    open_ = np.r_[close[0], close[:-1]]
    spread = np.abs(rng.normal(0, 0.006, n)) * close
    vol = rng.lognormal(10, 0.5, n)
    idx = pd.date_range("2025-01-01", periods=n, freq="4h", tz="UTC")
    return pd.DataFrame({"open": open_, "high": np.maximum(open_, close) + spread,
                         "low": np.minimum(open_, close) - spread, "close": close, "volume": vol,
                         "quote_volume": vol * close, "taker_buy_volume": vol * rng.uniform(0.3, 0.7, n)}, index=idx)


def wild_future(df, cut, seed):
    """Same past, made-up future."""
    out = df.copy()
    rng = np.random.default_rng(seed)
    out.iloc[cut:] = out.iloc[cut:].to_numpy() * rng.uniform(0.5, 2.0, size=out.iloc[cut:].shape)
    return out


def test_buy_share_is_bought_over_volume():
    df = candles()
    f = compute_features(df, "4h", "SOLUSDT")
    assert f["buy_share_4h"].iloc[-1] == pytest.approx(df["taker_buy_volume"].iloc[-1] / df["volume"].iloc[-1])
    six = df.iloc[-6:]  # 24 hours of 4h candles
    assert f["buy_share_24h"].iloc[-1] == pytest.approx(six["taker_buy_volume"].sum() / six["volume"].sum())


@pytest.mark.parametrize("cut", [300, 599])
def test_buy_share_does_not_use_future(cut):
    df = candles()
    full = compute_features(df, "4h", "SOLUSDT")[TAKER_FEATURES]
    changed = compute_features(wild_future(df, cut, 5), "4h", "SOLUSDT")[TAKER_FEATURES]
    pd.testing.assert_frame_equal(full.iloc[:cut], changed.iloc[:cut])


def test_no_taker_column_means_unknown():
    f = compute_features(candles().drop(columns="taker_buy_volume"), "4h", "SOLUSDT")
    assert f[TAKER_FEATURES].isna().all().all()


@pytest.mark.parametrize("cut", [300, 599])
def test_market_mood_does_not_use_future(cut):
    basket = {f"C{i}USDT": candles(seed=10 + i) for i in range(12)}
    full = market_mood(basket, "4h")
    changed = market_mood({s: wild_future(df, cut, i) for i, (s, df) in enumerate(basket.items())}, "4h")
    pd.testing.assert_frame_equal(full.iloc[:cut], changed.iloc[:cut])


def test_market_mood_needs_enough_coins():
    few = {f"C{i}USDT": candles(seed=10 + i) for i in range(config.MARKET_MIN_COINS - 1)}
    assert market_mood(few, "4h").isna().all().all()


def test_market_mood_joins_by_time():
    mood = market_mood({f"C{i}USDT": candles(seed=10 + i) for i in range(12)}, "4h")
    f = compute_features(candles(seed=99), "4h", "SOLUSDT", market=mood)
    assert f["mkt_above_ema50"].notna().sum() > 400
    pd.testing.assert_series_equal(f["mkt_above_ema50"], mood["mkt_above_ema50"].reindex(f.index), check_names=False)


def test_fng_uses_only_numbers_already_public():
    days = pd.date_range("2025-01-01", periods=30, freq="D", tz="UTC")
    fng = pd.Series(np.arange(30, dtype=float) + 10, index=days)  # 1 Jan = 10, 2 Jan = 11, ...
    idx = pd.DatetimeIndex(["2025-01-10 20:00", "2025-01-11 00:00"], tz="UTC")
    f = fng_features(fng, idx, "4h")
    # The 20:00 candle closes at 00:00 on the 11th: that day's number is not an hour old yet, so the 10th's
    assert f["fng"].iloc[0] == pytest.approx(0.19)
    # The 00:00 candle closes at 04:00: the 11th's number came out at 00:00
    assert f["fng"].iloc[1] == pytest.approx(0.20)
    assert f["fng_chg_7d"].iloc[1] == pytest.approx(0.07)  # 20 now, 13 a week before


def test_old_fng_counts_as_missing():
    fng = pd.Series(50.0, index=pd.date_range("2025-01-01", periods=5, freq="D", tz="UTC"))
    f = fng_features(fng, pd.DatetimeIndex(["2025-01-04 00:00", "2025-01-12 00:00"], tz="UTC"), "4h")
    assert f["fng"].iloc[0] == pytest.approx(0.5)
    assert np.isnan(f["fng"].iloc[1])  # the site stopped a week before


def test_no_fng_means_unknown():
    assert compute_features(candles(), "4h", "SOLUSDT")[FNG_FEATURES].isna().all().all()
