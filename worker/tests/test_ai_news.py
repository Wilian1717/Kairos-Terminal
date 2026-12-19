"""AI output validation, number guard, fallback (spec 9.2) and news dedupe (9.1)."""

from kairos import ai
from kairos.news import mentions
from kairos.news.dedupe import dedupe, jaccard, words

PAYLOAD = {"price": 98765.43, "stop_loss": 96500.0, "rsi_14": 61.2, "atr_pct": 1.35,
           "headlines": [{"id": "n1", "title": "ETF sees $73.72M inflows"}]}

REPORT = {"symbol": "BTCUSDT", "interval": "1h", "call": "PUMP", "confidence": 0.61, "entry": 100.0,
          "stop_loss": 96.5, "tps": [{"n": 1, "price": 103.5, "hit_rate": 0.6}],
          "levels": {"supports": [], "resistances": []}, "indicators": {"rsi_14": 55.0}, "tags": {}}
NEWS = [{"id": "n1", "title": "Bitcoin rises", "source": "coindesk", "published_at": "2026-12-19T08:00:00+00:00"}]


def test_number_guard_keeps_real_numbers_with_formatting():
    allowed = ai.allowed_numbers(PAYLOAD)
    text = "Price is near $98,765. RSI is 61.2, which is neutral. Inflows were $73.72M."
    assert ai.guard_text(text, allowed) == text


def test_number_guard_drops_invented_numbers():
    allowed = ai.allowed_numbers(PAYLOAD)
    text = "Price is 98,765.43. It could reach 120,000 soon. RSI is 61.2."
    assert ai.guard_text(text, allowed) == "Price is 98,765.43. RSI is 61.2."


def test_number_guard_accepts_percent_of_fractions():
    allowed = ai.allowed_numbers({"stop_dist": 0.035})
    assert ai.guard_text("The stop is 3.5% below.", allowed) == "The stop is 3.5% below."


def test_guard_ignores_labels_like_tp1_and_removes_em_dashes():
    allowed = ai.allowed_numbers({"price": 100})
    assert ai.guard_text("TP1 is close — watch EMA200.", allowed) == "TP1 is close, watch EMA200."


def test_explain_report_validates_and_filters(monkeypatch):
    reply = ('{"chart_explanation": "Price is 100. It will hit 500 tomorrow.", "news_summary": "Bitcoin rose.",'
             ' "news": [{"id": "n1", "sentiment": 0.6, "importance": 3, "type": "other"},'
             ' {"id": "zzz", "sentiment": 0.1, "importance": 1, "type": "other"}], "risk_notes": ["Use the stop."]}')
    monkeypatch.setattr(ai, "chat", lambda *a, **k: reply)
    out = ai.explain_report(REPORT, NEWS)
    assert out.chart_explanation == "Price is 100."
    assert [n.id for n in out.news] == ["n1"]   # unknown ids are dropped


def test_explain_report_rejects_bad_json(monkeypatch):
    monkeypatch.setattr(ai, "chat", lambda *a, **k: "sorry, I can't do that")
    assert ai.explain_report(REPORT, NEWS) is None


def test_explain_report_drops_only_bad_news_tags(monkeypatch):
    reply = ('{"chart_explanation": "Price is 100.", "news_summary": "y", "news": [{"id": "n1", "sentiment": "neutral",'
             ' "importance": 9}], "risk_notes": []}')
    monkeypatch.setattr(ai, "chat", lambda *a, **k: reply)
    out = ai.explain_report(REPORT, NEWS)
    assert out.chart_explanation == "Price is 100." and out.news == []   # bad tag dropped, text kept


def test_explain_report_rejects_missing_fields(monkeypatch):
    monkeypatch.setattr(ai, "chat", lambda *a, **k: '{"news": []}')
    assert ai.explain_report(REPORT, NEWS) is None


def test_fallback_when_ai_is_off(monkeypatch):
    monkeypatch.setattr(ai.config, "GEMINI_API_KEY", "")
    assert ai.explain_report(REPORT, NEWS) is None


def test_dedupe_drops_near_duplicates():
    items = [{"title": "Solana price jumps 10% as ETF hopes grow"},
             {"title": "Solana price jumps 10% as ETF hopes grow!"},
             {"title": "Ethereum upgrade delayed"}]
    assert [i["title"] for i in dedupe(items)] == [items[0]["title"], items[2]["title"]]
    assert jaccard(words("a b c d"), words("a b c d e")) == 0.8


def test_coin_mentions():
    assert mentions("SOL breaks $200", "SOLUSDT")
    assert mentions("Why solana is rising", "SOLUSDT")
    assert not mentions("The solution for traders", "SOLUSDT")
    assert not mentions("El sol brilla", "SOLUSDT")
