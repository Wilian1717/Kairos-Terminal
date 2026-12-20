"""News brake (safety), hot coins rules and coin news matching."""

import pandas as pd

from kairos import config, hot, safety
from kairos.news import mentions

NOW = pd.Timestamp("2026-12-20 10:00", tz="UTC")


def news(title, hours_ago=2, nid="n1"):
    return {"id": nid, "title": title, "url": "https://x.test/a", "source": "coindesk",
            "published_at": (NOW - pd.Timedelta(hours=hours_ago)).isoformat()}


BAD = {"n1": {"sentiment": -0.9, "importance": 5, "type": "hack"}}


# ---------------------------------------------------------------- news brake

def test_big_bad_news_stops_a_pump():
    b = safety.news_brake("PUMP", "SOLUSDT", [news("Solana DeFi app hacked for $50M")], BAD, NOW)
    assert b is not None and b["type"] == "hack"


def test_brake_never_touches_skip_or_dump():
    item = [news("Solana DeFi app hacked for $50M")]
    assert safety.news_brake("SKIP", "SOLUSDT", item, BAD, NOW) is None
    assert safety.news_brake("DUMP", "SOLUSDT", item, BAD, NOW) is None


def test_brake_ignores_old_small_or_other_coin_news():
    old = [news("Solana DeFi app hacked", hours_ago=config.NEWS_BRAKE_HOURS + 1)]
    assert safety.news_brake("PUMP", "SOLUSDT", old, BAD, NOW) is None
    small = {"n1": {"sentiment": -0.9, "importance": 3, "type": "hack"}}
    assert safety.news_brake("PUMP", "SOLUSDT", [news("Solana DeFi app hacked")], small, NOW) is None
    mild = {"n1": {"sentiment": -0.3, "importance": 5, "type": "hack"}}
    assert safety.news_brake("PUMP", "SOLUSDT", [news("Solana DeFi app hacked")], mild, NOW) is None
    other = [news("Ethereum bridge hacked")]
    assert safety.news_brake("PUMP", "SOLUSDT", other, BAD, NOW) is None


def test_brake_only_for_hacks_rules_and_delistings():
    macro = {"n1": {"sentiment": -0.9, "importance": 5, "type": "macro"}}
    assert safety.news_brake("PUMP", "SOLUSDT", [news("Solana falls as Fed hikes")], macro, NOW) is None


# ---------------------------------------------------------------- coin news matching

def test_everyday_word_tickers_need_a_dollar_sign_or_the_name():
    assert not mentions("NOT TODAY: markets wait for the Fed", "NOTUSDT")
    assert mentions("$NOT jumps after listing", "NOTUSDT")
    assert mentions("Notcoin jumps after listing", "NOTUSDT")
    assert mentions("SOL breaks out", "SOLUSDT")


def test_strict_matching_never_guesses_a_name():
    assert mentions("The id card of crypto", "IDUSDT") is False
    assert mentions("QNT price jumps", "QNTUSDT", strict=True)
    assert not mentions("a quant fund buys", "QNTUSDT", strict=True)


# ---------------------------------------------------------------- hot coins

def tick(symbol, vol, price=1.0, change=0.05):
    return {"symbol": symbol, "price": price, "change_24h": change, "quote_volume": vol}


def test_only_big_real_coins_count():
    coins = hot.liquid_coins([tick("SOLUSDT", 2e9), tick("USDCUSDT", 5e9), tick("TINYUSDT", 1e6),
                              tick("SOLBTC", 2e9), tick("WBTCUSDT", 1e8)])
    assert [c["symbol"] for c in coins] == ["SOLUSDT"]


def test_volume_ratio_uses_the_middle_day():
    days = [100.0] * 13 + [10_000.0]        # one crazy day doesn't change the usual day
    assert hot.volume_ratio(days, 300.0) == 3.0
    assert hot.volume_ratio([100.0] * 3, 300.0) is None   # too new


def test_hot_needs_news_and_much_more_trading():
    coins = [tick("AUSDT", 1e8), tick("BUSDT", 1e8), tick("CUSDT", 1e8)]
    news_by = {"AUSDT": [{}] * 3, "BUSDT": [{}] * 5, "CUSDT": [{}]}
    ratios = {"AUSDT": 4.0, "BUSDT": 1.2, "CUSDT": 9.0}
    picked = hot.pick(coins, news_by, ratios)
    assert [p["symbol"] for p in picked] == ["AUSDT"]   # B: normal trading. C: only one headline


def test_hot_list_is_sorted_and_capped():
    coins = [tick(f"C{i}USDT", 1e8) for i in range(8)]
    news_by = {c["symbol"]: [{}] * (i + 2) for i, c in enumerate(coins)}
    ratios = {c["symbol"]: 2.0 for c in coins}
    picked = hot.pick(coins, news_by, ratios)
    assert len(picked) == config.HOT_MAX_COINS
    assert picked[0]["symbol"] == "C7USDT"
    assert hot.score(50, 40.0) == config.HOT_MAX_RATIO_IN_SCORE * config.HOT_MAX_NEWS_IN_SCORE


def test_one_and_two_letter_tickers_need_the_name():
    assert not mentions("U.S. lawmakers debate crypto rules", "UUSDT")
    assert not mentions("ZK proofs explained", "ZKUSDT")
