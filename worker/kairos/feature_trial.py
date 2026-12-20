"""Try new information in the exam before Kairos uses it (a fair A/B test).

Each idea is tested the same way: the standard exam (walk-forward, Aug 2022 to
last month, 4h candles, the usual coins) runs once with Kairos's normal
information and once with the normal information plus the idea. Same months,
same coins, same settings. Only the information is different.

THE RULE (fixed before the first run, so a result can't be bent to fit):
an idea passes only if, compared with the normal information,
1. its log loss is lower over the whole test, and also in each half of it.
   Log loss = how surprised Kairos was by what really happened. Lower = better.
2. its log loss is lower in at least 60% of the test months (so it isn't one
   lucky stretch),
3. its AUC for "up" is not lower by more than 0.002. AUC = how well it ranks
   the real up-moves above the rest (0.5 = a coin flip, 1 = perfect).
4. its trades are not clearly worse. It is stopped if its average trade
   result is more than 0.15R below the normal one and its total return is
   lower too.
If more than one idea passes, they are tested together with the same rule.
They are used together only if that beats the best single idea.

A "control" made of random numbers runs too. It carries no information, so
it should fail. If it passes, the rule is too loose and nothing is adopted.

Run:  python -m kairos.feature_trial
The report is saved to output/feature_trial.md (and .json).
"""

from __future__ import annotations

import json
import time

import numpy as np
import pandas as pd
from sklearn.metrics import roc_auc_score

from kairos import config
from kairos.backtest import build_dataset, log, simulate, walk_forward
from kairos.features import TRIAL_GROUPS, feature_names
from kairos.performance import trade_metrics

CONTROL = "random numbers (control)"
CONTROL_FEATURES = ["noise_a", "noise_b"]

# The rule's numbers (see the top of this file)
MIN_MONTH_SHARE = 0.60
AUC_SLACK = 0.002
TRADE_VETO_R = 0.15


def _eps_clip(p: np.ndarray) -> np.ndarray:
    p = np.clip(p, 1e-6, 1.0)
    return p / p.sum(axis=1, keepdims=True)


def scores(data: pd.DataFrame, preds: pd.DataFrame) -> pd.DataFrame:
    """Per candle: the true label, log loss and the probabilities (test months only)."""
    df = data[["label"]].join(preds, how="inner").dropna(subset=["label"])
    y = df["label"].map({-1.0: 0, 0.0: 1, 1.0: 2}).to_numpy(dtype=int)
    p = _eps_clip(df[["p_down", "p_none", "p_up"]].to_numpy(dtype=float))
    out = pd.DataFrame({"y": y, "ll": -np.log(p[np.arange(len(y)), y]), "p_up": p[:, 2], "p_down": p[:, 0]},
                       index=df.index)
    out["month"] = out.index.get_level_values("time").tz_localize(None).to_period("M")
    return out


def summary(sc: pd.DataFrame, split: pd.Period) -> dict:
    return {
        "log_loss": float(sc["ll"].mean()),
        "first_half": float(sc.loc[sc["month"] < split, "ll"].mean()),
        "second_half": float(sc.loc[sc["month"] >= split, "ll"].mean()),
        "auc_up": float(roc_auc_score(sc["y"] == 2, sc["p_up"])),
        "auc_down": float(roc_auc_score(sc["y"] == 0, sc["p_down"])),
        "by_month": sc.groupby("month")["ll"].mean(),
    }


def judge(base: dict, new: dict, base_trades: dict, new_trades: dict) -> tuple[bool, list[str]]:
    """The fixed rule. Returns (passed, the reasons in plain words)."""
    months = base["by_month"].index.intersection(new["by_month"].index)
    better = float((new["by_month"][months] < base["by_month"][months]).mean())
    checks = [
        (new["log_loss"] < base["log_loss"], "lower log loss overall"),
        (new["first_half"] < base["first_half"], "lower log loss in the first half"),
        (new["second_half"] < base["second_half"], "lower log loss in the second half"),
        (better >= MIN_MONTH_SHARE, f"better in {better:.0%} of months (needs {MIN_MONTH_SHARE:.0%})"),
        (new["auc_up"] >= base["auc_up"] - AUC_SLACK, f"AUC up {new['auc_up']:.4f} vs {base['auc_up']:.4f}"),
    ]
    b_r, n_r = base_trades.get("expectancy_r", 0.0), new_trades.get("expectancy_r", 0.0)
    b_tot, n_tot = base_trades.get("total_return", 0.0), new_trades.get("total_return", 0.0)
    vetoed = n_r < b_r - TRADE_VETO_R and n_tot < b_tot
    checks.append((not vetoed, f"trades not clearly worse ({n_r:+.3f}R vs {b_r:+.3f}R)"))
    new["better_months"] = better
    return all(ok for ok, _ in checks), [("pass: " if ok else "FAIL: ") + why for ok, why in checks]


def run_variant(name: str, data: pd.DataFrame, features: list[str], candles_1h: dict, candles_iv: dict,
                interval: str, split: pd.Period | None) -> dict:
    t0 = time.time()
    log(f"--- {name}: {len(features)} features")
    preds = walk_forward(data, features)
    sc = scores(data, preds)
    if split is None:  # the halves: first half of the test months vs the second
        months = sorted(sc["month"].unique())
        split = months[len(months) // 2]
    trades, _ = simulate(data, preds, candles_1h, candles_iv, interval)
    m = trade_metrics(trades)
    res = summary(sc, split)
    res.update({"name": name, "features": features, "trades": m, "split": split,
                "months": int(sc["month"].nunique()), "rows": int(len(sc)), "minutes": (time.time() - t0) / 60})
    log(f"{name}: log loss {res['log_loss']:.5f}, AUC up {res['auc_up']:.4f}, {m.get('trades', 0)} trades")
    return res


def coverage(data: pd.DataFrame, cols: list[str], first: pd.Timestamp) -> dict[str, float]:
    """Share of test candles where each new column has a value."""
    t = data.index.get_level_values("time")
    part = data[t >= first]
    return {c: float(part[c].notna().mean()) for c in cols}


def to_markdown(results: list[dict], verdicts: dict, cover: dict, adopted: list[str], note: str) -> str:
    base = results[0]
    lines = ["# Extra information in the exam", "",
             f"Test months: {base['months']} ({base['by_month'].index.min()} to {base['by_month'].index.max()}), "
             f"{base['rows']:,} candles, split for the halves at {base['split']}.", "",
             "| Information | Log loss | vs normal | Better months | 1st half | 2nd half | AUC up | AUC down "
             "| Trades | Win | Avg result | Return | Passed? |",
             "|---|---|---|---|---|---|---|---|---|---|---|---|---|"]
    for r in results:
        t = r["trades"]
        diff = r["log_loss"] - base["log_loss"]
        bm = r.get("better_months")
        passed = verdicts.get(r["name"], (None, []))[0]
        lines.append(
            f"| {r['name']} | {r['log_loss']:.5f} | {diff:+.5f} | {'' if bm is None else f'{bm:.0%}'} "
            f"| {r['first_half']:.5f} | {r['second_half']:.5f} | {r['auc_up']:.4f} | {r['auc_down']:.4f} "
            f"| {t.get('trades', 0)} | {t.get('win_rate', 0):.0%} | {t.get('expectancy_r', 0):+.3f}R "
            f"| {t.get('total_return', 0):+.1%} | {'' if passed is None else ('yes' if passed else 'no')} |")
    lines += ["", "## Checks", ""]
    for name, (passed, why) in verdicts.items():
        lines.append(f"**{name}**: {'PASSED' if passed else 'failed'}")
        lines += [f"- {w}" for w in why]
        lines.append("")
    lines += ["## Data coverage in the test months", ""]
    lines += [f"- {c}: {v:.1%}" for c, v in cover.items()]
    lines += ["", "## Decision", "", note, "", f"Adopted: {', '.join(adopted) if adopted else 'nothing'}", ""]
    return "\n".join(lines)


def main(symbols: list[str] | None = None, interval: str = config.BASE_INTERVAL) -> dict:
    t0 = time.time()
    symbols = symbols or config.WATCHLIST
    data, candles_1h, candles_iv = build_dataset(symbols, interval, config.HISTORY_START, (0,), context=True)
    rng = np.random.default_rng(7)
    for c in CONTROL_FEATURES:
        data[c] = rng.normal(size=len(data))

    base_features = feature_names(interval)
    base = run_variant("normal information", data, base_features, candles_1h, candles_iv, interval, None)
    split = base["split"]
    first_test = base["by_month"].index.min().start_time.tz_localize("UTC")
    cover = coverage(data, [c for g in TRIAL_GROUPS.values() for c in g], first_test)

    results, verdicts = [base], {}
    groups = {**TRIAL_GROUPS, CONTROL: CONTROL_FEATURES}
    for name, cols in groups.items():
        r = run_variant(name, data, base_features + cols, candles_1h, candles_iv, interval, split)
        verdicts[name] = judge(base, r, base["trades"], r["trades"])
        results.append(r)

    passed = [n for n in TRIAL_GROUPS if verdicts[n][0]]
    adopted: list[str] = []
    if verdicts[CONTROL][0]:
        note = "The random control passed, so the rule is too loose here. Nothing is adopted."
    elif not passed:
        note = "No idea passed the rule. Kairos keeps its normal information."
    else:
        best = min(passed, key=lambda n: next(r["log_loss"] for r in results if r["name"] == n))
        adopted, note = [best], f"Best single idea: {best}."
        if len(passed) > 1:
            name = " + ".join(passed)
            cols = [c for n in passed for c in TRIAL_GROUPS[n]]
            r = run_variant(name, data, base_features + cols, candles_1h, candles_iv, interval, split)
            verdicts[name] = judge(base, r, base["trades"], r["trades"])
            results.append(r)
            best_ll = next(x["log_loss"] for x in results if x["name"] == best)
            if verdicts[name][0] and r["log_loss"] < best_ll:
                adopted, note = passed, f"Together they beat the best single idea ({best})."
            else:
                note += " Together they did not beat it, so only the best single idea is used."

    md = to_markdown(results, verdicts, cover, adopted, note)
    config.OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
    (config.OUTPUT_DIR / "feature_trial.md").write_text(md, encoding="utf-8")
    dump = [{k: ({str(m): x for m, x in v.items()} if isinstance(v, pd.Series) else v) for k, v in r.items()}
            for r in results]
    (config.OUTPUT_DIR / "feature_trial.json").write_text(
        json.dumps({"results": dump, "verdicts": verdicts, "coverage": cover, "adopted": adopted, "note": note},
                   default=str, indent=1), encoding="utf-8")
    log(f"done in {(time.time() - t0) / 60:.1f} min. Adopted: {adopted or 'nothing'}")
    return {"adopted": adopted, "note": note}


if __name__ == "__main__":
    main()
