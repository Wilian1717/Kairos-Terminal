"""Kairos command line. Run from the worker folder, for example:

    python -m kairos diagnostics
    python -m kairos backtest --interval 4h
    python -m kairos analyze                 (whole watchlist)
    python -m kairos analyze --symbol SOLUSDT --request-id <uuid>
    python -m kairos paper
    python -m kairos retrain
"""

from __future__ import annotations

import argparse
import json
import sys
import warnings

warnings.filterwarnings("ignore", category=UserWarning)  # keep the public logs short


def main() -> int:
    parser = argparse.ArgumentParser(prog="kairos")
    sub = parser.add_subparsers(dest="command", required=True)
    sub.add_parser("diagnostics", help="check every data source")

    bt = sub.add_parser("backtest", help="walk-forward backtest")
    bt.add_argument("--interval", default=None, help="1h or 4h (default: config.BASE_INTERVAL)")
    bt.add_argument("--symbols", default=None, help="comma separated, default: watchlist")
    bt.add_argument("--start", default=None, help="first history month, like 2021-01")
    bt.add_argument("--first-test", default=None, help="first test month, like 2023-01")
    bt.add_argument("--last-test", default=None, help="last test month")
    bt.add_argument("--params", default=None, help="JSON with the options above (from the website)")
    bt.add_argument("--request-id", default=None, help="analysis_requests row to update")
    bt.add_argument("--save-db", action="store_true", help="store the result in backtest_runs")
    bt.add_argument("--rolling", action="store_true", help="hourly calls on rolling 4h candles (test)")

    an = sub.add_parser("analyze", help="analyze the watchlist or one coin")
    an.add_argument("--symbol", default=None)
    an.add_argument("--request-id", default=None)

    sub.add_parser("paper", help="hourly paper trading check")

    rt = sub.add_parser("retrain", help="weekly retrain")
    rt.add_argument("--interval", default=None)

    args = parser.parse_args()
    if args.command == "diagnostics":
        from kairos import diagnostics
        return diagnostics.run()
    if args.command == "analyze":
        from kairos import analyze
        return analyze.run(symbol=(args.symbol or None) and args.symbol.upper(),
                           request_id=args.request_id or None)
    if args.command == "paper":
        from kairos import paper
        return paper.run()
    if args.command == "retrain":
        from kairos import retrain
        return retrain.run(args.interval)
    if args.command == "backtest":
        return run_backtest(args)
    return 1


def run_backtest(args) -> int:
    from kairos import backtest, config
    p = json.loads(args.params) if args.params else {}
    symbols = p.get("symbols") or (args.symbols.split(",") if args.symbols else None)
    interval = p.get("interval") or args.interval or config.BASE_INTERVAL
    opts = dict(symbols=symbols, interval=interval, start=p.get("start") or args.start or config.HISTORY_START,
                first_test=p.get("first_test") or args.first_test, last_test=p.get("last_test") or args.last_test)
    if not (args.save_db or args.request_id):
        print(backtest.to_markdown(backtest.run(**opts, rolling=args.rolling)))
        return 0

    from kairos.db import DB, now_iso
    db = DB()
    run_id = db.start_run("backtest")
    if args.request_id:
        db.update("analysis_requests", {"id": f"eq.{args.request_id}"}, {"status": "running", "started_at": now_iso()})
    try:
        if interval not in ("1h", "4h") or (symbols and not all(s in config.COIN_IDS for s in symbols)):
            raise ValueError("backtest supports 1h/4h and watchlist coins only")
        result, _ = backtest.evaluate(**opts)
        result_id = backtest.save_db(db, result, {**opts, "source": "button"}, args.request_id)
        if args.request_id:
            db.update("analysis_requests", {"id": f"eq.{args.request_id}"},
                      {"status": "done", "result_id": result_id, "finished_at": now_iso()})
        db.finish_run(run_id, "ok", {"runtime_s": result["runtime_s"]})
        print("backtest: saved")
        return 0
    except Exception as e:
        msg = f"{type(e).__name__}: {str(e)[:300]}"
        if args.request_id:
            db.update("analysis_requests", {"id": f"eq.{args.request_id}"},
                      {"status": "error", "error": msg, "finished_at": now_iso()})
        db.finish_run(run_id, "error", {"fatal": msg})
        print("backtest: failed")
        return 1


if __name__ == "__main__":
    sys.exit(main())
