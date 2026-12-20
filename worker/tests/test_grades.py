"""The live report card: every regular check is marked 16 hours later."""

import pandas as pd

from kairos import paper

HOUR = pd.Timedelta(hours=1)
NOW = pd.Timestamp.now(tz="UTC").floor("h")


class FakeDB:
    """Just enough of kairos.db.DB: eq., is.null and not.is.null filters."""

    def __init__(self, reports: list[dict]):
        self.t = {"reports": [dict(r) for r in reports]}

    @staticmethod
    def _match(row: dict, filters: dict | None) -> bool:
        for key, cond in (filters or {}).items():
            op, _, val = cond.partition(".")
            v = row.get(key)
            v = str(v).lower() if isinstance(v, bool) else v
            if op == "eq" and str(v) != val:
                return False
            if op == "is" and val == "null" and v is not None:
                return False
            if op == "not" and val == "is.null" and v is None:
                return False
        return True

    def select(self, table, filters=None, select="*", order=None, limit=None):
        rows = [dict(r) for r in self.t.get(table, []) if self._match(r, filters)]
        rows.sort(key=lambda r: r["candle_time"])
        return rows[:limit] if limit else rows

    def update(self, table, filters, values):
        for r in self.t.get(table, []):
            if self._match(r, filters):
                r.update(values)
        return []


class FakeProvider:
    def __init__(self, candles: dict[str, pd.DataFrame]):
        self.c = candles
        self.calls = 0

    def klines_since(self, symbol, interval, start):
        self.calls += 1
        c = self.c.get(symbol, pd.DataFrame(columns=["high", "low", "close"]))
        return c[c.index >= start]


def hours(start: pd.Timestamp, bars: list[tuple[float, float]]) -> pd.DataFrame:
    """1h candles from `start`; each bar is (high, low)."""
    idx = pd.date_range(start, periods=len(bars), freq="1h")
    return pd.DataFrame([{"high": h, "low": lo, "close": (h + lo) / 2} for h, lo in bars], index=idx)


def report(rid: str, candle_time: pd.Timestamp, **kw) -> dict:
    # entry 100 and ATR 2: R = 1.5 x 2 = 3, so the barriers are 103 and 97
    return {"id": rid, "symbol": "SOLUSDT", "interval": "4h", "candle_time": candle_time.isoformat(),
            "entry": 100.0, "atr": 2.0, "horizon_hours": 16, "p_up": 0.4, "scheduled": True,
            "low_liquidity": False, "graded_at": None, "outcome": None, **kw}


def run(monkeypatch, reports, bars, start):
    db = FakeDB(reports)
    provider = FakeProvider({"SOLUSDT": hours(start, bars)})
    monkeypatch.setattr(paper, "get_provider", lambda: provider)
    done = paper.grade_checks(db)
    return {r["id"]: r for r in db.t["reports"]}, done, provider


QUIET = (102.0, 98.0)  # inside both barriers
OLD = NOW - pd.Timedelta(hours=30)  # candle opened 30 h ago: closed 26 h ago, 16 h horizon over


def test_up_first(monkeypatch):
    rows, done, _ = run(monkeypatch, [report("a", OLD)], [QUIET, QUIET, (103.5, 99.0)] + [QUIET] * 13, OLD + 4 * HOUR)
    assert done == 1 and rows["a"]["outcome"] == 1 and rows["a"]["graded_at"]


def test_down_first(monkeypatch):
    rows, _, _ = run(monkeypatch, [report("a", OLD)], [QUIET, (101.0, 96.5), (104.0, 99.0)] + [QUIET] * 13, OLD + 4 * HOUR)
    assert rows["a"]["outcome"] == -1


def test_neither(monkeypatch):
    rows, _, _ = run(monkeypatch, [report("a", OLD)], [QUIET] * 16, OLD + 4 * HOUR)
    assert rows["a"]["outcome"] == 0


def test_both_in_one_hour_counts_as_down(monkeypatch):
    rows, _, _ = run(monkeypatch, [report("a", OLD)], [(103.5, 96.5)] + [QUIET] * 15, OLD + 4 * HOUR)
    assert rows["a"]["outcome"] == -1


def test_moves_after_the_16_hours_do_not_count(monkeypatch):
    rows, _, _ = run(monkeypatch, [report("a", OLD)], [QUIET] * 16 + [(110.0, 99.0)], OLD + 4 * HOUR)
    assert rows["a"]["outcome"] == 0


def test_candles_that_stop_early_mean_wait(monkeypatch):
    # Only 10 of the 16 hours came back: no "neither" yet, try again next hour
    rows, done, _ = run(monkeypatch, [report("a", OLD)], [QUIET] * 10, OLD + 4 * HOUR)
    assert done == 0 and rows["a"]["graded_at"] is None


def test_not_over_yet_is_left_alone(monkeypatch):
    recent = NOW - pd.Timedelta(hours=8)  # closed 4 h ago: 12 hours still to go
    rows, done, _ = run(monkeypatch, [report("a", recent)], [QUIET] * 4, recent + 4 * HOUR)
    assert done == 0 and rows["a"]["graded_at"] is None


def test_only_regular_big_coin_checks(monkeypatch):
    reports = [report("asked", OLD, scheduled=False), report("small", OLD, low_liquidity=True),
               report("old_style", OLD, p_up=None), report("done", OLD, graded_at="x", outcome=1)]
    rows, done, provider = run(monkeypatch, reports, [QUIET] * 16, OLD + 4 * HOUR)
    assert done == 0 and provider.calls == 0
    assert rows["asked"]["graded_at"] is None and rows["small"]["graded_at"] is None


def test_one_download_per_coin(monkeypatch):
    reports = [report("a", OLD), report("b", OLD + 4 * HOUR)]
    rows, done, provider = run(monkeypatch, reports, [QUIET] * 2 + [(103.5, 99.0)] + [QUIET] * 17, OLD + 4 * HOUR)
    assert done == 2 and provider.calls == 1
    assert rows["a"]["outcome"] == 1 and rows["b"]["outcome"] == 0  # b starts after the jump


def test_no_candles_for_days_closes_without_a_mark(monkeypatch):
    long_ago = NOW - pd.Timedelta(days=5)
    rows, done, _ = run(monkeypatch, [report("a", long_ago)], [], long_ago)
    assert done == 1 and rows["a"]["outcome"] is None and rows["a"]["graded_at"]
