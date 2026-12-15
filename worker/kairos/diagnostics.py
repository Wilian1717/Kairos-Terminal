"""Check every outside source and print OK / FAIL / SKIP (spec sections 12 and 14).

SKIP means the secret for that source is not set, so it was not tested.
Exit code is 1 only if Binance fails, because nothing works without candles.
"""

from __future__ import annotations

import sys
from typing import Callable

import feedparser

from kairos import config, http
from kairos.data.market import get_provider


class Skip(Exception):
    pass


def check_binance_klines() -> str:
    df = get_provider().klines("BTCUSDT", "1h", 5)
    last = df.iloc[-1]
    return f"{len(df)} closed candles, last close {last['close']:.2f} at {df.index[-1]:%Y-%m-%d %H:%M} UTC"


def check_binance_volume() -> str:
    vol = get_provider().quote_volume_24h("BTCUSDT")
    return f"BTC 24h volume ${vol / 1e6:,.0f}M"


def check_binance_history() -> str:
    df = get_provider().history_month("BTCUSDT", "1h", 2025, 1)
    if df is None or df.empty:
        raise RuntimeError("no data for 2025-01")
    return f"2025-01: {len(df)} candles, first {df.index[0]:%Y-%m-%d %H:%M} (timestamps normalized)"


def check_cryptopanic() -> str:
    if not config.CRYPTOPANIC_TOKEN:
        raise Skip("CRYPTOPANIC_TOKEN not set")
    resp = http.get(config.CRYPTOPANIC_URL,
                    params={"auth_token": config.CRYPTOPANIC_TOKEN, "currencies": "BTC", "public": "true"})
    return f"{len(resp.json().get('results', []))} posts for BTC"


def check_google_news() -> str:
    resp = http.get(config.GOOGLE_NEWS_URL,
                    params={"q": "bitcoin crypto when:1d", "hl": "en-US", "gl": "US", "ceid": "US:en"})
    feed = feedparser.parse(resp.text)
    return f"{len(feed.entries)} headlines"


def check_market_rss() -> str:
    parts = []
    for name, url in config.MARKET_RSS_FEEDS.items():
        try:
            feed = feedparser.parse(http.get(url, retries=1).text)
            parts.append(f"{name} {len(feed.entries)}")
        except Exception as e:  # one feed down is fine, report which
            parts.append(f"{name} FAIL ({type(e).__name__})")
    if all("FAIL" in p for p in parts):
        raise RuntimeError(", ".join(parts))
    return ", ".join(parts)


def check_fx() -> str:
    data = http.get(config.FX_URL).json()
    return f"1 USD = Rp {data['rate']:,.0f} (Bank Indonesia, {data['date']})"


def check_github_models() -> str:
    if not config.GITHUB_TOKEN:
        raise Skip("GITHUB_TOKEN not set")
    resp = http.post(
        config.GITHUB_MODELS_URL,
        json={"model": config.AI_MODEL, "max_tokens": 5,
              "messages": [{"role": "user", "content": "Reply with the word OK."}]},
        headers={"Authorization": f"Bearer {config.GITHUB_TOKEN}", "Content-Type": "application/json"},
        retries=1,
    )
    if "json" not in resp.headers.get("content-type", ""):
        # Seen on some networks: a proxy answers instead of GitHub
        raise RuntimeError(f"non-JSON reply {resp.text[:40]!r}: something on this network is intercepting the request")
    reply = resp.json()["choices"][0]["message"]["content"].strip()
    return f"{config.AI_MODEL} replied: {reply!r}"


def check_supabase() -> str:
    if not (config.SUPABASE_URL and config.SUPABASE_SERVICE_ROLE_KEY):
        raise Skip("SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY not set")
    key = config.SUPABASE_SERVICE_ROLE_KEY
    http.get(f"{config.SUPABASE_URL.rstrip('/')}/rest/v1/", headers={"apikey": key}, retries=1)
    return "REST API reachable with the service key"


CHECKS: list[tuple[str, Callable[[], str], bool]] = [
    # (name, check, critical)
    ("Binance data-api klines", check_binance_klines, True),
    ("Binance 24h volume", check_binance_volume, True),
    ("Binance history zips", check_binance_history, True),
    ("CryptoPanic", check_cryptopanic, False),
    ("Google News RSS", check_google_news, False),
    ("Market RSS feeds", check_market_rss, False),
    ("Frankfurter USD/IDR", check_fx, False),
    ("GitHub Models", check_github_models, False),
    ("Supabase", check_supabase, False),
]


def run() -> int:
    critical_failed = False
    for name, check, critical in CHECKS:
        try:
            print(f"OK    {name}: {check()}")
        except Skip as s:
            print(f"SKIP  {name}: {s}")
        except Exception as e:
            print(f"FAIL  {name}: {type(e).__name__}: {e}")
            critical_failed |= critical
        sys.stdout.flush()
    if critical_failed:
        print("\nBinance failed: switch MARKET_DATA_PROVIDER in config.py (spec section 14).")
        return 1
    print("\nGood to go: market data works.")
    return 0
