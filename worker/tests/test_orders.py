""""Buy at a price" orders: filled the first minute the price reaches yours."""

import pandas as pd

from kairos import paper

MIN = pd.Timedelta(minutes=1)


class FakeDB:
    """Just enough of kairos.db.DB for the order code: eq./is.null filters."""

    def __init__(self, tables: dict):
        self.t = {k: [dict(r) for r in v] for k, v in tables.items()}
        self.n = 0

    @staticmethod
    def _match(row: dict, filters: dict | None) -> bool:
        for key, cond in (filters or {}).items():
            op, _, val = cond.partition(".")
            if op == "eq" and str(row.get(key)) != val:
                return False
            if op == "is" and val == "null" and row.get(key) is not None:
                return False
        return True

    def select(self, table, filters=None, select="*", order=None, limit=None):
        rows = [dict(r) for r in self.t.get(table, []) if self._match(r, filters)]
        return rows[:limit] if limit else rows

    def update(self, table, filters, values):
        out = []
        for r in self.t.get(table, []):
            if self._match(r, filters):
                r.update(values)
                out.append(dict(r))
        return out

    def insert(self, table, rows, upsert=False, on_conflict=None):
        out = []
        for r in rows if isinstance(rows, list) else [rows]:
            self.n += 1
            row = {"id": f"new{self.n}", **r}
            self.t.setdefault(table, []).append(row)
            out.append(dict(row))
        return out


class FakeProvider:
    def __init__(self, candles: pd.DataFrame):
        self.c = candles

    def klines_range(self, symbol, interval, start, end):
        return self.c[(self.c.index >= start) & (self.c["close_time"] < end)]


def minutes(start: pd.Timestamp, bars: list[tuple[float, float]]) -> pd.DataFrame:
    """1-minute candles from `start`; each bar is (open, low)."""
    idx = pd.date_range(start, periods=len(bars), freq="1min")
    df = pd.DataFrame([{"open": o, "high": max(o, lo) + 0.5, "low": lo, "close": o, "volume": 1.0} for o, lo in bars],
                      index=idx)
    df["close_time"] = df.index + MIN - pd.Timedelta(milliseconds=1)
    return df


NOW = pd.Timestamp.now(tz="UTC").floor("min")
PLACED = NOW - pd.Timedelta(hours=2) + pd.Timedelta(seconds=20)   # mid-minute, like a real click


def setup(monkeypatch, bars, placed=PLACED, expires=None, status="waiting", open_trades=()):
    order = {
        "id": "o1", "account_id": "acc", "symbol": "SOLUSDT", "limit_price": 95.0, "amount_usd": 200.0,
        "stop": 90.0, "tps": [100.0, 105.0], "tp_fracs": None, "placed_at": placed.isoformat(),
        "expires_at": (expires or placed + pd.Timedelta(days=3)).isoformat(), "status": status,
        "checked_until": None, "kairos": {"call": "SKIP"},
    }
    db = FakeDB({
        "practice_orders": [order],
        "paper_accounts": [{"id": "acc", "kind": "manual", "start_balance_usd": 1000.0, "equity_multiplier": 1.0}],
        "paper_trades": [dict(t) for t in open_trades],
        "trade_snapshots": [],
    })
    start = placed.floor("min") - 5 * MIN   # a few minutes before the order, which must not count
    monkeypatch.setattr(paper, "get_provider", lambda: FakeProvider(minutes(start, bars)))
    return db


def test_bought_at_your_price_the_first_minute_it_gets_there(monkeypatch):
    # 5 minutes before the order and the minute of the click itself: dips there must not count
    # (they may have happened before you clicked). Then 99, 96, and a dip to 94.5.
    bars = [(100, 94)] * 5 + [(100, 94), (99, 98), (97, 96), (96, 94.5), (95.5, 93)]
    db = setup(monkeypatch, bars)
    stats = paper.fill_orders(db)
    assert stats["filled"] == 1
    trade = db.t["paper_trades"][0]
    assert trade["entry"] == 95.0                       # your price, no slippage
    assert trade["entry_kind"] == "limit" and trade["source"] == "manual"
    assert trade["size_pct"] == 0.2                     # $200 of $1,000
    first_dip = PLACED.ceil("min") + 2 * MIN            # the 3rd whole minute after the click
    assert pd.Timestamp(trade["opened_at"]) == first_dip
    o = db.t["practice_orders"][0]
    assert o["status"] == "filled" and o["trade_id"] == trade["id"] and o["fill_price"] == 95.0
    snap = db.t["trade_snapshots"][0]
    assert snap["kind"] == "entry" and snap["data"]["order"]["limit_price"] == 95.0


def test_a_jump_below_your_price_gives_the_better_price(monkeypatch):
    bars = [(100, 99)] * 5 + [(100, 99), (93, 92)]
    db = setup(monkeypatch, bars)
    paper.fill_orders(db)
    assert db.t["paper_trades"][0]["entry"] == 93.0


def test_not_reached_keeps_waiting_and_remembers_how_far_it_checked(monkeypatch):
    bars = [(100, 99)] * 30
    db = setup(monkeypatch, bars)
    stats = paper.fill_orders(db)
    o = db.t["practice_orders"][0]
    assert stats["filled"] == 0 and o["status"] == "waiting"
    last_open = PLACED.floor("min") - 5 * MIN + 29 * MIN
    assert pd.Timestamp(o["checked_until"]) == last_open + MIN
    assert not db.t["paper_trades"]


def test_ends_without_a_buy_after_its_time(monkeypatch):
    placed = NOW - pd.Timedelta(days=2)
    db = setup(monkeypatch, [(100, 99)] * 30, placed=placed, expires=placed + pd.Timedelta(days=1))
    stats = paper.fill_orders(db)
    o = db.t["practice_orders"][0]
    assert stats["expired"] == 1 and o["status"] == "expired" and o["note"]
    assert not db.t["paper_trades"]


def test_a_dip_after_the_end_does_not_count(monkeypatch):
    placed = NOW - pd.Timedelta(days=1, minutes=10)
    # the order ends 1 day after the click; the dip comes 5 minutes after that
    bars = [(100, 99)] * (5 + 24 * 60 + 5) + [(94, 93)]
    db = setup(monkeypatch, bars, placed=placed, expires=placed + pd.Timedelta(days=1))
    paper.fill_orders(db)
    assert db.t["practice_orders"][0]["status"] == "expired"
    assert not db.t["paper_trades"]


def test_cancelled_a_moment_before_means_nothing_is_bought(monkeypatch):
    db = setup(monkeypatch, [(100, 99)], status="cancelled")
    o = dict(db.t["practice_orders"][0], status="waiting")    # the worker read it while it was still waiting
    assert paper.open_from_order(db, o, NOW, 95.0) is False
    assert not db.t["paper_trades"]


def test_an_open_trade_on_the_coin_cancels_the_order(monkeypatch):
    bars = [(100, 99)] * 6 + [(96, 94)]
    db = setup(monkeypatch, bars, open_trades=[{"id": "t0", "account_id": "acc", "symbol": "SOLUSDT",
                                                "status": "open", "size_pct": 0.1}])
    paper.fill_orders(db)
    o = db.t["practice_orders"][0]
    assert o["status"] == "cancelled" and "open trade" in o["note"]
    assert len(db.t["paper_trades"]) == 1                      # only the old one
