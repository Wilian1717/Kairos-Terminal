"""Call, entry, stop, TPs and position size for one coin (spec 6.5 to 6.8).

Pure functions only (no network, no database), so the backtest and the live
analysis build reports in exactly the same way.
"""

from __future__ import annotations

import math

import numpy as np
import pandas as pd

from kairos import config
from kairos.levels import _window_swings, position_size, stop_and_tps, support_resistance
from kairos.performance import btc_mood, bucket_label, setup_type


def decide_call(p_up: float, p_down: float) -> str:
    """PUMP / DUMP only when the model is clearly leaning one way, else SKIP."""
    if p_up >= config.CALL_MIN_PROB and p_up - p_down >= config.CALL_MIN_MARGIN:
        return "PUMP"
    if p_down >= config.CALL_MIN_PROB and p_down - p_up >= config.CALL_MIN_MARGIN:
        return "DUMP"
    return "SKIP"


def confidence(call: str, p_up: float, p_down: float) -> float:
    """Calibrated probability of the side we called (for SKIP: the larger one)."""
    if call == "PUMP":
        return p_up
    if call == "DUMP":
        return p_down
    return max(p_up, p_down)


def hit_rates_for(conf: float, table: dict | None) -> list[float | None]:
    """Historical TP1..TP5 hit rates for this confidence bucket (6.6)."""
    if not table:
        return [None] * len(config.TP_R_MULTIPLES)
    b = table.get(bucket_label(conf) or "", {})
    if b.get("n", 0) >= config.MIN_BUCKET_TRADES:
        return b["tp"]
    return table.get("all", {}).get("tp", [None] * len(config.TP_R_MULTIPLES))


def trade_levels(candles: pd.DataFrame, atr_now: float) -> dict:
    """Levels for the last candle of `candles` (which must end at the call candle)."""
    entry = float(candles["close"].iloc[-1])
    supports, resistances = support_resistance(candles, atr_now, entry)
    _, swing_lows = _window_swings(candles)
    stop, tps = stop_and_tps(entry, atr_now, swing_lows.tolist(), [r[0] for r in resistances])
    return {"entry": entry, "stop": stop, "tps": tps, "swing_lows": [float(x) for x in swing_lows],
            "supports": supports, "resistances": resistances}


def plan_rules() -> dict:
    """The stop and target rules (6.6) as numbers, saved with each plan so the website
    can apply Kairos's exact rules at another price (it never keeps its own copy)."""
    return {"stop_buffer_atr": config.STOP_BUFFER_ATR, "stop_min_atr": config.STOP_MIN_ATR,
            "stop_max_atr": config.STOP_MAX_ATR, "stop_fallback_atr": config.STOP_FALLBACK_ATR,
            "tp_r_multiples": config.TP_R_MULTIPLES, "tp_snap_atr": config.TP_SNAP_ATR,
            "tp_snap_offset_atr": config.TP_SNAP_OFFSET_ATR}


def _num(x) -> float | None:
    """NaN-safe float for JSON."""
    if x is None:
        return None
    x = float(x)
    return None if math.isnan(x) or math.isinf(x) else x


def tags_for(row: pd.Series) -> dict:
    """Simple words the AI (and the patterns page) can use."""
    trend = "sideways"
    if row.get("dist_ema200", np.nan) > 0 and row.get("ema50_slope", np.nan) > 0:
        trend = "up"
    elif row.get("dist_ema200", np.nan) < 0 and row.get("ema50_slope", np.nan) < 0:
        trend = "down"
    vz = row.get("vol_z_24h", np.nan)
    volume = "high" if vz > 1 else "low" if vz < -0.5 else "normal"
    return {
        "trend": trend,
        "btc_mood": btc_mood(row.get("btc_ret_24h"), row.get("btc_above_ema200")),
        "volume": volume,
        "setup": setup_type(row["close"], row.get("prev_high_20"), row.get("dist_support")),
    }


def build_report(symbol: str, interval: str, candles: pd.DataFrame, feats: pd.DataFrame,
                 proba: np.ndarray | None, hit_table: dict | None,
                 quote_volume_24h: float, risk_pct: float = config.RISK_PCT) -> dict:
    """Everything the website shows about one coin, from numbers only.

    candles/feats end at the last CLOSED candle. proba = [p_down, p_none, p_up].
    """
    row = feats.iloc[-1]
    t = feats.index[-1]
    atr_now = float(row["atr"])
    low_liq = quote_volume_24h < config.MIN_QUOTE_VOLUME_USD
    rep = {
        "symbol": symbol,
        "candle_time": t.isoformat(),
        "interval": interval,
        "horizon_hours": config.HORIZON_HOURS_BY_INTERVAL[interval],
        "atr": atr_now,
        "low_liquidity": low_liq,
        "quote_volume_24h": quote_volume_24h,
        "call": "SKIP", "p_up": None, "p_down": None, "confidence": None,
        "entry": float(row["close"]), "stop_loss": None, "tps": [], "size_pct": None,
        "plan": None,
    }
    supports, resistances = support_resistance(candles, atr_now, float(row["close"]))
    rep["levels"] = {
        "supports": [{"price": p, "touches": n} for p, n in supports[:2]],
        "resistances": [{"price": p, "touches": n} for p, n in resistances[:2]],
    }
    rep["indicators"] = {k: _num(row.get(k)) for k in [
        "rsi_14", "atr_pct", "bb_width", "dist_ema20", "dist_ema50", "dist_ema200", "ema50_slope",
        "vol_z_24h", "vol_z_72h", "ret_24h", "ret_72h", "btc_ret_4h", "btc_ret_24h", "btc_dist_ema200",
        "dist_support", "dist_resistance", "move_4h_atr"]}
    rep["tags"] = tags_for(row)

    if low_liq:
        return rep  # no signal for small coins

    # Where Kairos WOULD put the stop and targets if someone bought now. Shown in
    # "My practice" for every call; Kairos itself only trades it on a PUMP.
    lv = trade_levels(candles, atr_now)
    rep["plan"] = {
        "stop": lv["stop"], "tps": lv["tps"],
        # What the rules need to make the same kind of plan at another price
        # (when the price has moved since the check, or for a "buy at a price" order)
        "entry": lv["entry"], "atr": atr_now, "swing_lows": lv["swing_lows"],
        "levels": sorted({p for p, _ in lv["supports"] + lv["resistances"]}),
        "rules": plan_rules(),
    }
    if proba is None:
        return rep  # no model yet

    p_down, p_up = float(proba[0]), float(proba[2])
    call = decide_call(p_up, p_down)
    conf = confidence(call, p_up, p_down)
    rep.update({"call": call, "p_up": p_up, "p_down": p_down, "confidence": conf})

    if call == "PUMP":
        rates = hit_rates_for(conf, hit_table)
        rep["stop_loss"] = lv["stop"]
        rep["tps"] = [{"n": i + 1, "price": p, "hit_rate": rates[i]} for i, p in enumerate(lv["tps"])]
        sz = position_size(1.0, risk_pct, lv["entry"], lv["stop"])
        rep["size_pct"] = sz["size_pct"]
        rep["size_capped"] = sz["capped"]
        rep["indicators"]["stop_atr"] = (lv["entry"] - lv["stop"]) / atr_now
    return rep
