"""Weekly retrain (spec section 3 flow 4, Milestone 8).

1. Walk-forward backtest on all history: honest metrics, TP hit rates, edge status.
2. Train the live model on the latest 18 months (same split and calibration).
3. Upload it to Supabase Storage and make it the active version.
"""

from __future__ import annotations

import pandas as pd

from kairos import backtest, config
from kairos.db import DB
from kairos.features import feature_names
from kairos.model import split_train_window, train

KEEP_VERSIONS = 8  # older model files are deleted from storage


def log(msg: str) -> None:
    print(msg, flush=True)


def run(interval: str | None = None) -> int:
    interval = interval or config.BASE_INTERVAL
    db = DB()
    if db.backup_run_not_needed("retrain", 12 * 60):
        log("retrain: already done by the Supabase timer")
        return 0
    run_id = db.start_run("retrain")
    try:
        result, data = backtest.evaluate(config.WATCHLIST, interval)
        backtest.save_local(result)

        # Live model: same recipe as every walk-forward month, ending now
        trainable = data[data["label"].notna() & data["atr"].notna()]
        end = trainable.index.get_level_values("time").max() + pd.Timedelta(hours=config.PURGE_HOURS)
        fit_df, calib_df = split_train_window(trainable, end)
        now = pd.Timestamp.now(tz="UTC")
        version = f"{now:%Y-%m-%d-%H%M}-{interval}"
        model = train(fit_df, calib_df, feature_names(interval), meta={
            "version": version, "interval": interval, "trained_at": now.isoformat(),
            "fit_rows": len(fit_df), "calib_rows": len(calib_df), "calibration": config.CALIBRATION,
            "symbols": config.WATCHLIST,
        })
        path = f"{version}.json"
        db.upload("models", path, model.to_json().encode())

        keep = ["metrics", "per_coin", "by_confidence", "hit_rates_by_bucket", "dump", "calibration",
                "buy_and_hold", "period", "interval", "symbols", "costs", "edge_status", "calibration_method"]
        metrics = {k: result[k] for k in keep if k in result}
        db.update("model_versions", {"active": "eq.true"}, {"active": False})
        db.insert("model_versions", {"version": version, "storage_path": path, "metrics": metrics,
                                     "active": True, "edge_status": result["edge_status"]})
        backtest.save_db(db, result, {"source": "retrain", "interval": interval, "symbols": config.WATCHLIST})

        # Keep storage small
        old = db.select("model_versions", order="created_at.desc")[KEEP_VERSIONS:]
        if old:
            db.remove("models", [o["storage_path"] for o in old])
            for o in old:
                db.delete("model_versions", {"id": f"eq.{o['id']}"})

        db.finish_run(run_id, "ok", {"version": version, "edge_status": result["edge_status"],
                                     "runtime_s": result["runtime_s"]})
        log(f"retrain ok: {version}")
        return 0
    except Exception as e:
        db.finish_run(run_id, "error", {"fatal": f"{type(e).__name__}: {str(e)[:300]}"})
        log(f"retrain failed: {type(e).__name__}")
        raise
