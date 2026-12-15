"""Kairos command line.

Run from the worker folder:  python -m kairos diagnostics
Commands are added milestone by milestone (spec section 15).
"""

from __future__ import annotations

import argparse
import sys


def main() -> int:
    parser = argparse.ArgumentParser(prog="kairos")
    sub = parser.add_subparsers(dest="command", required=True)
    sub.add_parser("diagnostics", help="check every data source")
    # Coming next: backtest (M1), analyze (M2-4), paper (M4), retrain (M8)

    args = parser.parse_args()
    if args.command == "diagnostics":
        from kairos import diagnostics
        return diagnostics.run()
    return 1


if __name__ == "__main__":
    sys.exit(main())
