"""Scoreboard math, patterns and cause tags (spec 7 and 10).

Shared by the backtest and the paper trader so both report the same numbers.
"""

from __future__ import annotations

import numpy as np
import pandas as pd

from kairos import config


# ---------------------------------------------------------------- scoreboard

def longest_losing_streak(rs: list[float]) -> int:
    best = cur = 0
    for r in rs:
        cur = cur + 1 if r < 0 else 0
        best = max(best, cur)
    return best


def max_drawdown(equity: list[float]) -> float:
    """Biggest drop from a peak, as a fraction (0.12 = -12%)."""
    peak, worst = 1.0, 0.0
    for e in equity:
        peak = max(peak, e)
        worst = max(worst, 1 - e / peak)
    return worst


def equity_curve(trades: list[dict]) -> list[dict]:
    """Account value over time, starting at 1.0. Each trade moves it by
    size x trade return, in the order trades closed."""
    eq = 1.0
    points = []
    for t in sorted(trades, key=lambda x: x["closed_at"]):
        eq *= 1 + t["size_frac"] * t["pnl_pct"]
        points.append({"time": pd.Timestamp(t["closed_at"]).isoformat(), "equity": eq})
    return points


def bootstrap_ci(values: list[float], samples: int = config.BOOTSTRAP_SAMPLES,
                 seed: int = 7) -> tuple[float, float] | None:
    """5% to 95% range for the average, by resampling the trades.

    If the range includes 0, the 'edge' could easily be luck.
    """
    if len(values) < 10:
        return None
    rng = np.random.default_rng(seed)
    arr = np.asarray(values)
    means = rng.choice(arr, size=(samples, len(arr)), replace=True).mean(axis=1)
    return float(np.percentile(means, 5)), float(np.percentile(means, 95))


def trade_metrics(trades: list[dict]) -> dict:
    """Win rate, expectancy, profit factor, drawdown and friends."""
    closed = [t for t in trades if t.get("r_multiple") is not None]
    rs = [t["r_multiple"] for t in sorted(closed, key=lambda x: x["closed_at"])]
    n = len(rs)
    if n == 0:
        return {"trades": 0}
    wins = [r for r in rs if r > 0]
    losses = [r for r in rs if r <= 0]
    curve = equity_curve(closed)
    eq = [p["equity"] for p in curve]
    ci = bootstrap_ci(rs)
    return {
        "trades": n,
        "win_rate": len(wins) / n,
        "avg_win_r": float(np.mean(wins)) if wins else 0.0,
        "avg_loss_r": float(np.mean(losses)) if losses else 0.0,
        "expectancy_r": float(np.mean(rs)),
        "expectancy_ci": list(ci) if ci else None,
        "profit_factor": (sum(wins) / -sum(losses)) if losses and sum(losses) < 0 else None,
        "total_return": eq[-1] - 1,
        "max_drawdown": max_drawdown(eq),
        "longest_losing_streak": longest_losing_streak(rs),
        "tp_hit_rates": tp_hit_rates([t["tp_hits"] for t in closed]),
        "avg_size_pct": float(np.mean([t["size_frac"] for t in closed])),
        "exit_reasons": {k: int(v) for k, v in pd.Series([t["exit_reason"] for t in closed]).value_counts().items()},
    }


def tp_hit_rates(hits: list[list[bool]]) -> list[float | None]:
    """Share of trades that reached each target.

    Your own trades can have fewer than 5 targets, so a trade only counts for
    the targets it had. None = no trade had that target.
    """
    out = []
    for i in range(max((len(h) for h in hits), default=0)):
        had = [h[i] for h in hits if len(h) > i]
        out.append(sum(had) / len(had) if had else None)
    return out


def bucket_label(conf: float | None, edges: list[float] = config.CONF_BUCKETS) -> str | None:
    if conf is None:
        return None
    for lo, hi in zip(edges[:-1], edges[1:]):
        if lo <= conf < hi:
            return f"{lo:.2f}-{min(hi, 1.0):.2f}"
    return None


def hit_rates_by_bucket(trades: list[dict]) -> dict:
    """TP1..TP5 hit rate per confidence bucket, used on every PUMP report (6.6)."""
    out = {}
    closed = [t for t in trades if t.get("r_multiple") is not None]
    if closed:
        out["all"] = {"n": len(closed),
                      "tp": np.array([t["tp_hits"] for t in closed], dtype=float).mean(axis=0).tolist()}
    groups: dict[str, list] = {}
    for t in closed:
        groups.setdefault(bucket_label(t["confidence"]) or "other", []).append(t["tp_hits"])
    for b, hits in groups.items():
        out[b] = {"n": len(hits), "tp": np.array(hits, dtype=float).mean(axis=0).tolist()}
    return out


# ---------------------------------------------------------------- patterns (10)

def btc_mood(btc_ret_24h: float | None, btc_above_ema200: float | None) -> str:
    """up / down / sideways from BTC's 24h move and its EMA 200."""
    if btc_ret_24h is None or btc_above_ema200 is None or np.isnan(btc_ret_24h) or np.isnan(btc_above_ema200):
        return "sideways"
    if btc_ret_24h >= 0.01 and btc_above_ema200 >= 0.5:
        return "up"
    if btc_ret_24h <= -0.01 and btc_above_ema200 < 0.5:
        return "down"
    return "sideways"


def setup_type(close: float, prev_high_20: float | None, dist_support: float | None) -> str:
    """support bounce / breakout / other."""
    if prev_high_20 is not None and not np.isnan(prev_high_20) and close > prev_high_20:
        return "breakout"
    if dist_support is not None and not np.isnan(dist_support) and dist_support <= 1.0:
        return "support_bounce"
    return "other"


def _group_stats(trades: list[dict], key) -> dict:
    groups: dict[str, list[float]] = {}
    for t in trades:
        groups.setdefault(str(key(t)), []).append(t["r_multiple"])
    return {k: {"trades": len(v), "win_rate": sum(r > 0 for r in v) / len(v),
                "expectancy_r": float(np.mean(v))} for k, v in sorted(groups.items())}


def patterns(trades: list[dict]) -> dict:
    closed = [t for t in trades if t.get("r_multiple") is not None]
    if not closed:
        return {}

    def tod(t):
        h = pd.Timestamp(t["opened_at"]).hour
        return f"{h // 6 * 6:02d}-{h // 6 * 6 + 6:02d} UTC"

    return {
        "by_coin": _group_stats(closed, lambda t: t["symbol"]),
        "by_btc_mood": _group_stats(closed, lambda t: t.get("btc_mood") or "sideways"),
        "by_confidence": _group_stats(closed, lambda t: bucket_label(t.get("confidence")) or "other"),
        "by_setup": _group_stats(closed, lambda t: t.get("setup") or "other"),
        "by_news": _group_stats(closed, lambda t: "big news" if t.get("big_news") else "no big news"),
        "by_time_of_day": _group_stats(closed, tod),
    }


# ---------------------------------------------------------------- cause tags (10)

def cause_tags(entry: dict, btc_move: float | None, headlines_after: list[dict]) -> list[str]:
    """Rule-based 'likely causes' for a closed trade.

    entry: snapshot data at entry (features). btc_move: BTC return during the
    trade. headlines_after: news published after entry with AI sentiment.
    """
    tags = []
    if btc_move is not None:
        if btc_move <= -0.02:
            tags.append("btc_dump")
        elif btc_move >= 0.02:
            tags.append("btc_pump")
    for h in headlines_after:
        if (h.get("importance") or 0) >= 3:
            s = h.get("sentiment")
            if s is not None and s <= -0.5 and "bad_news" not in tags:
                tags.append("bad_news")
            if s is not None and s >= 0.5 and "good_news" not in tags:
                tags.append("good_news")
    if entry.get("dist_ema200") is not None and entry["dist_ema200"] < 0:
        tags.append("against_trend")
    if entry.get("stop_atr") is not None and entry["stop_atr"] < 1.0:
        tags.append("stop_too_tight")
    if entry.get("move_4h_atr") is not None and entry["move_4h_atr"] > 1.5:
        tags.append("late_entry")
    if entry.get("vol_z_24h") is not None and entry["vol_z_24h"] < -0.5:
        tags.append("low_volume")
    return tags
