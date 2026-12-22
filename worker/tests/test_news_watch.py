"""The hourly news watch: warns about big news on coins in open trades, never trades."""

import json

import pandas as pd

from kairos import ai, config, news_watch

NOW = pd.Timestamp("2026-12-22 08:00", tz="UTC")
H = pd.Timedelta(hours=1)


class FakeDB:
    """Just enough of kairos.db.DB: eq., in. and gte. filters, insert with upsert."""

    def __init__(self, trades=None, watched=None):
        self.t = {"paper_trades": list(trades or []), "watched_news": list(watched or [])}
        self.inserts = 0

    @staticmethod
    def _match(row, filters):
        for key, cond in (filters or {}).items():
            op, _, val = cond.partition(".")
            v = row.get(key)
            if op == "eq" and str(v) != val:
                return False
            if op == "in" and str(v) not in val.strip("()").split(","):
                return False
            if op == "gte" and pd.Timestamp(v) < pd.Timestamp(val):
                return False
        return True

    def select(self, table, filters=None, select="*", order=None, limit=None):
        return [dict(r) for r in self.t[table] if self._match(r, filters)]

    def insert(self, table, rows, upsert=False, on_conflict=None):
        self.inserts += 1
        self.t[table] += rows
        return rows


def trade(symbol, opened_h_ago=24, status="open"):
    return {"symbol": symbol, "opened_at": (NOW - opened_h_ago * H).isoformat(), "status": status}


def item(title, h_ago=1, url=None):
    return {"title": title, "url": url or f"https://example.com/{abs(hash(title))}", "source": "coindesk",
            "published_at": (NOW - h_ago * H).isoformat()}


def rater(scores):
    """A stand-in for the AI: scores by words in the title. Records what it was asked."""
    calls = []

    def rate(asks):
        calls.append(asks)
        out = {}
        for a in asks:
            for word, r in scores.items():
                if word in a["title"]:
                    out[a["id"]] = r
        return out

    rate.calls = calls
    return rate


BAD = {"sentiment": -0.9, "importance": 5, "type": "hack"}
GOOD = {"sentiment": 0.8, "importance": 4, "type": "listing"}
BIG = {"sentiment": 0.0, "importance": 4, "type": "regulation"}
MINOR = {"sentiment": -0.9, "importance": 2, "type": "other"}


def test_levels_follow_the_config():
    assert news_watch.level_for(BAD) == "bad"
    assert news_watch.level_for(GOOD) == "good"
    assert news_watch.level_for(BIG) == "big"
    assert news_watch.level_for(MINOR) is None   # bad but small: no warning
    assert news_watch.level_for({"sentiment": config.NEWS_WATCH_BAD, "importance": config.NEWS_WATCH_MIN_IMPORTANCE}) == "bad"


def test_no_open_trades_reads_no_news():
    fetched = []
    db = FakeDB(trades=[trade("SOLUSDT", status="closed")])
    out = news_watch.watch(db, NOW, fetch=lambda s: fetched.append(s) or [], rate=rater({}))
    assert out["coins"] == 0 and fetched == []


def test_saves_scored_headlines_and_counts_warnings():
    db = FakeDB(trades=[trade("SOLUSDT"), trade("BTCUSDT")])
    news = {
        "SOLUSDT": [item("Solana bridge hack drains funds"), item("Solana holds steady in quiet trading", 2)],
        "BTCUSDT": [item("Bitcoin ETF gets approval in new market", 3)],
    }
    rate = rater({"hack": BAD, "steady": MINOR, "ETF": GOOD})
    out = news_watch.watch(db, NOW, fetch=lambda s: news[s], rate=rate)
    assert out == {"coins": 2, "new": 3, "alerts": 2, "failed": 0}
    levels = {r["title"]: r["level"] for r in db.t["watched_news"]}
    assert levels["Solana bridge hack drains funds"] == "bad"
    assert levels["Solana holds steady in quiet trading"] is None   # kept so it's never scored again
    assert levels["Bitcoin ETF gets approval in new market"] == "good"
    assert len(rate.calls) == 1   # one AI request for every coin


def test_old_news_and_news_from_before_the_buy_are_skipped():
    db = FakeDB(trades=[trade("SOLUSDT", opened_h_ago=2)])
    news = [item("Solana hack before you bought", 3), item("Solana hack last week", 30), item("Solana hack now", 1)]
    rate = rater({"hack": BAD})
    news_watch.watch(db, NOW, fetch=lambda s: news, rate=rate)
    assert [r["title"] for r in db.t["watched_news"]] == ["Solana hack now"]


def test_headlines_must_name_the_coin():
    db = FakeDB(trades=[trade("SOLUSDT")])
    news = [item("Crypto market falls after exchange hack"), item("SOL drops after exchange hack", 2)]
    news_watch.watch(db, NOW, fetch=lambda s: news, rate=rater({"hack": BAD}))
    assert [r["title"] for r in db.t["watched_news"]] == ["SOL drops after exchange hack"]


def test_a_headline_is_scored_only_once():
    seen = {"symbol": "SOLUSDT", "title": "Solana hack drains funds", "published_at": (NOW - H).isoformat()}
    db = FakeDB(trades=[trade("SOLUSDT")], watched=[seen])
    rate = rater({"hack": BAD})
    out = news_watch.watch(db, NOW, fetch=lambda s: [item("Solana hack drains funds")], rate=rate)
    assert out["new"] == 0 and rate.calls == [] and db.inserts == 0


def test_near_copies_of_one_story_count_once():
    db = FakeDB(trades=[trade("SOLUSDT")])
    news = [item("Solana network hit by major hack today", 1), item("Solana network hit by major hack", 2)]
    news_watch.watch(db, NOW, fetch=lambda s: news, rate=rater({"hack": BAD}))
    assert len(db.t["watched_news"]) == 1


def test_ai_failure_saves_nothing_so_the_next_hour_retries():
    db = FakeDB(trades=[trade("SOLUSDT")])
    out = news_watch.watch(db, NOW, fetch=lambda s: [item("Solana hack")], rate=lambda asks: None)
    assert out["ai_failed"] and db.t["watched_news"] == []


def test_headlines_the_ai_skipped_are_not_saved():
    db = FakeDB(trades=[trade("SOLUSDT")])
    news = [item("Solana hack drains funds"), item("Solana price moves sideways", 2)]
    news_watch.watch(db, NOW, fetch=lambda s: news, rate=rater({"hack": BAD}))
    assert [r["title"] for r in db.t["watched_news"]] == ["Solana hack drains funds"]


def test_one_failing_coin_does_not_stop_the_others():
    db = FakeDB(trades=[trade("SOLUSDT"), trade("BTCUSDT")])

    def fetch(s):
        if s == "BTCUSDT":
            raise TimeoutError
        return [item("Solana hack drains funds")]

    out = news_watch.watch(db, NOW, fetch=fetch, rate=rater({"hack": BAD}))
    assert out["failed"] == 1 and out["new"] == 1


def test_at_most_the_newest_headlines_go_to_the_ai(monkeypatch):
    monkeypatch.setattr(config, "NEWS_WATCH_MAX_HEADLINES", 2)
    db = FakeDB(trades=[trade("SOLUSDT")])
    news = [item(f"Solana story number {w}", h) for h, w in ((1, "alpha"), (2, "bravo"), (3, "charlie"))]
    rate = rater({"story": MINOR})
    news_watch.watch(db, NOW, fetch=lambda s: news, rate=rate)
    assert [a["title"] for a in rate.calls[0]] == ["Solana story number alpha", "Solana story number bravo"]


def test_counts_only_no_coins_or_headlines_in_the_result():
    """The result goes to the run log; the repo is public, so it must not name coins you hold."""
    db = FakeDB(trades=[trade("SOLUSDT")])
    out = news_watch.watch(db, NOW, fetch=lambda s: [item("Solana hack drains funds")], rate=rater({"hack": BAD}))
    assert "SOL" not in json.dumps(out) and "hack" not in json.dumps(out)


def test_rate_headlines_keeps_good_tags_and_drops_bad_ones(monkeypatch):
    reply = {"news": [
        {"id": "w1", "sentiment": -0.9, "importance": 5, "type": "hack"},
        {"id": "w2", "sentiment": 3.0, "importance": 5, "type": "hack"},      # out of range: dropped
        {"id": "w9", "sentiment": 0.1, "importance": 1, "type": "other"},     # not asked: dropped
    ]}
    monkeypatch.setattr(ai, "chat", lambda *a, **k: json.dumps(reply))
    asks = [{"id": "w1", "coin": "SOL", "title": "t1", "source": "x"}, {"id": "w2", "coin": "SOL", "title": "t2", "source": "x"}]
    assert ai.rate_headlines(asks) == {"w1": {"sentiment": -0.9, "importance": 5, "type": "hack"}}


def test_rate_headlines_returns_none_when_the_ai_fails(monkeypatch):
    def boom(*a, **k):
        raise RuntimeError("quota")

    monkeypatch.setattr(ai, "chat", boom)
    assert ai.rate_headlines([{"id": "w1", "coin": "SOL", "title": "t", "source": "x"}]) is None
