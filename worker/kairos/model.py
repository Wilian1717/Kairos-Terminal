"""Train, calibrate, save and load the model (spec 6.4).

One LightGBM model for all coins (coin id is a feature). Its raw
probabilities are then calibrated, so "70%" means price really went up about
70% of the time in data the model did not train on.

Saved as plain JSON (no pickle), so a model file can't run code when loaded.
"""

from __future__ import annotations

import json
from dataclasses import dataclass, field

import lightgbm as lgb
import numpy as np
import pandas as pd
from sklearn.isotonic import IsotonicRegression
from sklearn.linear_model import LogisticRegression

from kairos import config

CLASSES = ["down", "none", "up"]          # class ids 0, 1, 2
LABEL_TO_CLASS = {-1: 0, 0: 1, 1: 2}


@dataclass
class KairosModel:
    booster: lgb.Booster
    calibrators: list            # per class: {"kind": "isotonic"|"sigmoid", ...} or None
    features: list[str]
    params: dict
    meta: dict = field(default_factory=dict)

    def raw_proba(self, X: pd.DataFrame) -> np.ndarray:
        return self.booster.predict(X[self.features])

    def predict_proba(self, X: pd.DataFrame) -> np.ndarray:
        """Calibrated probabilities [p_down, p_none, p_up], rows sum to 1."""
        raw = self.raw_proba(X)
        cal = np.empty_like(raw)
        for k, c in enumerate(self.calibrators):
            cal[:, k] = apply_calibrator(c, raw[:, k])
        cal = np.clip(cal, 1e-6, None)
        return cal / cal.sum(axis=1, keepdims=True)

    def to_json(self) -> str:
        return json.dumps({
            "booster": self.booster.model_to_string(),
            "calibrators": self.calibrators,
            "features": self.features,
            "params": self.params,
            "meta": self.meta,
        })

    @classmethod
    def from_json(cls, text: str) -> "KairosModel":
        d = json.loads(text)
        return cls(lgb.Booster(model_str=d["booster"]), d["calibrators"], d["features"], d["params"],
                   d.get("meta", {}))


def fit_base(train: pd.DataFrame, features: list[str], params: dict | None = None) -> lgb.Booster:
    params = dict(params or config.LGBM_PARAMS)
    # The classifier sets these itself from the labels
    params.pop("objective", None)
    params.pop("num_class", None)
    y = train["label"].map(LABEL_TO_CLASS).to_numpy()
    clf = lgb.LGBMClassifier(**params)
    # coin_id is a category (BTC is not "less than" ETH), not a number
    clf.fit(train[features], y, categorical_feature=["coin_id"])
    return clf.booster_


def _logit(p: np.ndarray) -> np.ndarray:
    p = np.clip(p, 1e-6, 1 - 1e-6)
    return np.log(p / (1 - p))


def apply_calibrator(c: dict | None, p: np.ndarray) -> np.ndarray:
    if c is None:
        return p
    if c["kind"] == "sigmoid":
        return 1 / (1 + np.exp(-(c["a"] * _logit(p) + c["b"])))
    # isotonic: same math as IsotonicRegression.predict with clipping
    return np.interp(p, c["x"], c["y"])


def fit_calibrators(raw: np.ndarray, labels: pd.Series, method: str = config.CALIBRATION) -> list:
    """One calibrator per class, fitted on data the model did not train on.

    sigmoid: a smooth S-curve (2 numbers per class). It can't overfit the
    rare high-probability cases the way isotonic (a step curve) can.
    """
    y = labels.map(LABEL_TO_CLASS).to_numpy()
    cals: list = []
    for k in range(3):
        target = (y == k).astype(int)
        if target.sum() < 30 or target.sum() > len(target) - 30:
            cals.append(None)  # too few examples to calibrate this class
            continue
        if method == "sigmoid":
            lr = LogisticRegression(C=1e4)
            lr.fit(_logit(raw[:, k]).reshape(-1, 1), target)
            cals.append({"kind": "sigmoid", "a": float(lr.coef_[0][0]), "b": float(lr.intercept_[0])})
        else:
            iso = IsotonicRegression(out_of_bounds="clip", y_min=0.0, y_max=1.0)
            iso.fit(raw[:, k], target)
            cals.append({"kind": "isotonic", "x": iso.X_thresholds_.tolist(), "y": iso.y_thresholds_.tolist()})
    return cals


def train(fit_df: pd.DataFrame, calib_df: pd.DataFrame, features: list[str],
          params: dict | None = None, meta: dict | None = None) -> KairosModel:
    """Fit on older data, calibrate on the newer, held-out part."""
    booster = fit_base(fit_df, features, params)
    raw = booster.predict(calib_df[features])
    cals = fit_calibrators(raw, calib_df["label"])
    return KairosModel(booster, cals, features, dict(params or config.LGBM_PARAMS), meta or {})


def split_train_window(data: pd.DataFrame, end: pd.Timestamp, months: int = config.TRAIN_MONTHS,
                       calib_months: int = config.CALIB_MONTHS, purge_hours: int = config.PURGE_HOURS):
    """Rows for training a model used from `end` onward.

    Training covers `months` before `end`. The last `calib_months` are held
    out for calibration. A purge gap sits before each boundary so labels
    (which look ahead) never overlap the next part.
    """
    purge = pd.Timedelta(hours=purge_hours)
    start = end - pd.DateOffset(months=months)
    calib_start = end - pd.DateOffset(months=calib_months)
    t = data.index.get_level_values("time")
    fit_df = data[(t >= start) & (t < calib_start - purge)]
    calib_df = data[(t >= calib_start) & (t < end - purge)]
    return fit_df, calib_df
