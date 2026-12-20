"""News for one coin (spec 9.1): Google News + crypto site RSS (+ CryptoPanic if a token is set).

Market feeds are fetched once per run and shared by all coins, so we never
hit the same source twice in one run.
"""

from __future__ import annotations

import calendar
import re
from datetime import datetime, timedelta, timezone

import feedparser

from kairos import config, http
from kairos.news.dedupe import dedupe

_market_cache: list[dict] | None = None
failed_sources: list[str] = []   # read by the run log


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _published(entry) -> datetime | None:
    t = entry.get("published_parsed") or entry.get("updated_parsed")
    if not t:
        return None
    return datetime.fromtimestamp(calendar.timegm(t), tz=timezone.utc)


def coin_terms(symbol: str) -> tuple[str, list[str]]:
    base = symbol.removesuffix("USDT")
    return base, config.COIN_NAMES.get(base, [base.lower()])


def mentions(text: str, symbol: str, strict: bool = False) -> bool:
    """Does the text talk about this coin? Names ignore case, the ticker must be upper case
    (so 'SOL' matches but the word 'sol' in another language does not).

    Tickers that are everyday words (config.TICKER_NEEDS_NAME, like NOT or ONE) only
    count as "$NOT" or by the coin's name. strict=True (hot coins, ~100 coins at
    once) never guesses a name from the ticker.
    """
    base = symbol.removesuffix("USDT")
    ambiguous = base in config.TICKER_NEEDS_NAME or len(base) <= 2   # "U" would match "U.S."
    names = config.COIN_NAMES.get(base) or ([] if strict or ambiguous else [base.lower()])
    if re.search(rf"\${re.escape(base)}\b", text):
        return True
    if not ambiguous and re.search(rf"(?<![A-Za-z0-9$]){re.escape(base)}(?![A-Za-z0-9])", text):
        return True
    low = text.lower()
    return any(re.search(rf"\b{re.escape(n)}\b", low) for n in names)


def _item(source: str, title: str, url: str, published: datetime | None) -> dict:
    return {"source": source, "title": title.strip(), "url": url,
            "published_at": published.isoformat() if published else None,
            "fetched_at": _now().isoformat()}


def google_news(symbol: str) -> list[dict]:
    base, names = coin_terms(symbol)
    return _google(f"{names[0]} crypto when:1d")


def general_news() -> list[dict]:
    """Top crypto headlines of the last day (one request), used to find hot coins."""
    return _google(config.HOT_GENERAL_NEWS_QUERY)


def _google(query: str) -> list[dict]:
    resp = http.get(config.GOOGLE_NEWS_URL, params={"q": query, "hl": "en-US", "gl": "US", "ceid": "US:en"})
    out = []
    for e in feedparser.parse(resp.text).entries:
        publisher = (e.get("source") or {}).get("title", "")
        title = e.get("title", "")
        if publisher and title.endswith(f" - {publisher}"):
            title = title[: -len(publisher) - 3]  # Google adds " - Publisher" to titles
        out.append(_item(f"google/{publisher or 'news'}", title, e.get("link", ""), _published(e)))
    return out


def market_feeds() -> list[dict]:
    global _market_cache
    if _market_cache is not None:
        return _market_cache
    items = []
    for name, url in config.MARKET_RSS_FEEDS.items():
        try:
            for e in feedparser.parse(http.get(url, retries=2).text).entries:
                it = _item(name, e.get("title", ""), e.get("link", ""), _published(e))
                it["_summary"] = re.sub(r"<[^>]+>", " ", e.get("summary", ""))[:500]
                items.append(it)
        except Exception:
            failed_sources.append(name)
    _market_cache = items
    return items


def cryptopanic(symbol: str) -> list[dict]:
    if not config.CRYPTOPANIC_TOKEN:
        return []  # paid only now: optional
    base, _ = coin_terms(symbol)
    resp = http.get(config.CRYPTOPANIC_URL, params={"auth_token": config.CRYPTOPANIC_TOKEN,
                                                    "currencies": base, "public": "true"})
    out = []
    for p in resp.json().get("results", []):
        pub = p.get("published_at")
        dt = datetime.fromisoformat(pub.replace("Z", "+00:00")) if pub else None
        out.append(_item("cryptopanic", p.get("title", ""), p.get("url") or "", dt))
    return out


def recent_headlines(hours: int = 24) -> list[dict]:
    """Every headline of the last `hours` from the market feeds and Google's top crypto
    news, newest first, near-duplicates dropped. Used to find hot coins."""
    items = [{k: v for k, v in it.items() if not k.startswith("_")} for it in market_feeds()]
    try:
        items += general_news()
    except Exception:
        failed_sources.append("google-general")
    now = _now()
    items = [it for it in items if it["title"] and it["published_at"]
             and now - datetime.fromisoformat(it["published_at"]) <= timedelta(hours=hours)]
    items.sort(key=lambda it: it["published_at"], reverse=True)
    return dedupe(items)


def fetch_news(symbol: str, max_items: int = config.NEWS_MAX_ITEMS) -> list[dict]:
    """Up to 10 recent, de-duplicated headlines about this coin, newest first."""
    items: list[dict] = []
    for name, fn in (("google", google_news), ("cryptopanic", cryptopanic)):
        try:
            items += fn(symbol)
        except Exception:
            failed_sources.append(name)
    for it in market_feeds():
        if mentions(it["title"], symbol) or mentions(it.get("_summary", ""), symbol):
            items.append({k: v for k, v in it.items() if not k.startswith("_")})

    items = [it for it in items if it["title"] and it["published_at"]]
    now = _now()
    for window in (24, 72):  # last 24h; quiet coins get up to 72h
        recent = [it for it in items if now - datetime.fromisoformat(it["published_at"]) <= timedelta(hours=window)]
        if len(recent) >= 3:
            break
    # Headlines that name the coin come first, then newest first
    recent.sort(key=lambda it: (mentions(it["title"], symbol), it["published_at"]), reverse=True)
    picked = dedupe(recent)[:max_items]
    picked.sort(key=lambda it: it["published_at"], reverse=True)
    for i, it in enumerate(picked, 1):
        it["id"] = f"n{i}"
    return picked
