"""Every threshold and default for Kairos lives here.

Why one file: when you want to tune something (fees, call thresholds, TP
multiples) you change it in one place, and the backtest picks it up.
Section numbers refer to KAIROS_SPEC.md.
"""

from __future__ import annotations

import os
from pathlib import Path

# Load .env when running locally. In GitHub Actions the values come from Secrets.
try:
    from dotenv import load_dotenv

    load_dotenv(Path(__file__).resolve().parents[2] / ".env")
except ImportError:  # dotenv is optional
    pass

# ---------------------------------------------------------------- paths
WORKER_DIR = Path(__file__).resolve().parents[1]
CACHE_DIR = WORKER_DIR / "cache"      # downloaded history (git-ignored)
OUTPUT_DIR = WORKER_DIR / "output"    # backtest results (git-ignored)
MODELS_DIR = WORKER_DIR / "models"    # local model files (git-ignored)

# ---------------------------------------------------------------- secrets (env)
SUPABASE_URL = os.getenv("SUPABASE_URL", "")
SUPABASE_SERVICE_ROLE_KEY = os.getenv("SUPABASE_SERVICE_ROLE_KEY", "")
OWNER_USER_ID = os.getenv("OWNER_USER_ID", "")
CRYPTOPANIC_TOKEN = os.getenv("CRYPTOPANIC_TOKEN", "")
GEMINI_API_KEY = os.getenv("GEMINI_API_KEY", "")

# ---------------------------------------------------------------- data sources (5)
BINANCE_API_URL = "https://data-api.binance.vision/api/v3"
BINANCE_HISTORY_URL = "https://data.binance.vision/data/spot/monthly/klines"
# CryptoPanic API went paid-only (Dec 2026): optional, skipped when no token
CRYPTOPANIC_URL = os.getenv("CRYPTOPANIC_URL", "https://cryptopanic.com/api/developer/v2/posts/")
GOOGLE_NEWS_URL = "https://news.google.com/rss/search"
MARKET_RSS_FEEDS = {
    "coindesk": "https://www.coindesk.com/arc/outboundfeeds/rss/",
    "cointelegraph": "https://cointelegraph.com/rss",
    "decrypt": "https://decrypt.co/feed",
    "theblock": "https://www.theblock.co/rss.xml",
    "cryptonews": "https://cryptonews.com/news/feed/",
}
FX_URL = "https://api.frankfurter.dev/v2/rate/USD/IDR?providers=BI"
# GitHub Models was retired on 2026-07-30, so the AI text uses the Gemini free tier
# through its OpenAI-compatible endpoint. "-latest" aliases follow Google's current model.
AI_URL = "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions"
AI_MODEL = "gemini-flash-lite-latest"
MARKET_DATA_PROVIDER = "binance"  # switch here if Binance gets blocked (14)

HTTP_TIMEOUT_S = 20
HTTP_RETRIES = 3

# ---------------------------------------------------------------- coins (6.1)
BASE_INTERVAL = "4h"        # candle size the model uses. 4h beat 1h in the backtest: fees eat less of each trade
WATCHLIST = ["BTCUSDT", "ETHUSDT", "SOLUSDT", "BNBUSDT", "XRPUSDT"]
# The model sees the coin as a number. Fixed ids so a saved model stays valid.
COIN_IDS = {"BTCUSDT": 0, "ETHUSDT": 1, "SOLUSDT": 2, "BNBUSDT": 3, "XRPUSDT": 4}
# Names used to find news about a coin (ticker is matched too).
# Only names that can't be an everyday word ("near" or "render" alone would match too much).
COIN_NAMES = {
    "BTC": ["bitcoin"], "ETH": ["ethereum", "ether"], "SOL": ["solana"],
    "BNB": ["bnb", "binance coin"], "XRP": ["xrp", "ripple"], "DOGE": ["dogecoin"],
    "ADA": ["cardano"], "AVAX": ["avalanche"], "LINK": ["chainlink"], "TRX": ["tron"],
    "DOT": ["polkadot"], "LTC": ["litecoin"], "TON": ["toncoin"], "SUI": ["sui"],
    "SHIB": ["shiba inu"], "PEPE": ["pepe"], "WIF": ["dogwifhat"], "BONK": ["bonk"],
    "NEAR": ["near protocol"], "APT": ["aptos"], "ARB": ["arbitrum"], "OP": ["optimism network", "op mainnet"],
    "INJ": ["injective"], "TIA": ["celestia"], "FET": ["fetch.ai"], "RENDER": ["render network"],
    "HBAR": ["hedera"], "XLM": ["stellar lumens", "stellar network"], "BCH": ["bitcoin cash"], "ETC": ["ethereum classic"],
    "FIL": ["filecoin"], "ICP": ["internet computer"], "UNI": ["uniswap"], "AAVE": ["aave"],
    "ATOM": ["cosmos"], "ENA": ["ethena"], "ONDO": ["ondo"], "PENDLE": ["pendle"],
    "WLD": ["worldcoin"], "TRUMP": ["trump memecoin", "official trump"], "JUP": ["jupiter exchange"],
    "TAO": ["bittensor"], "ALGO": ["algorand"], "VET": ["vechain"], "SAND": ["the sandbox"],
    "MANA": ["decentraland"], "LDO": ["lido"], "RUNE": ["thorchain"], "SEI": ["sei network"],
    "HYPE": ["hyperliquid"], "PENGU": ["pudgy penguins"], "EIGEN": ["eigenlayer"],
    "ZRO": ["layerzero"], "STRK": ["starknet"], "IMX": ["immutable x"], "FLOKI": ["floki"],
    "NOT": ["notcoin"], "QNT": ["quant network"], "KAIA": ["kaia"], "POL": ["polygon"],
    "CAKE": ["pancakeswap"], "CRV": ["curve dao"], "GALA": ["gala games"], "JASMY": ["jasmycoin"],
}
# Tickers that are also everyday words or short abbreviations: only "$NOT" or the
# coin's name counts as news about them, never the bare word.
TICKER_NEEDS_NAME = {"ONE", "NOT", "GAS", "ID", "ME", "IO", "OM", "AI", "ACT", "PEOPLE", "TRUMP", "OP",
                     "SUN", "MOVE", "LAYER", "USUAL", "HIGH", "MAGIC", "GAME", "COW", "CAT", "DOGS",
                     "BANANA", "HOOK", "FUN", "TRU", "ALT", "SAND", "MASK", "ORDER", "SIGN", "WAL",
                     "RED", "BIO", "NIL", "INIT", "HOME", "TREE", "SOON", "PLUME", "TOWNS", "SAHARA",
                     "KERNEL", "AWE", "SPK", "DOLO", "MITO", "ERA", "OPEN", "HOLO", "AVNT", "LINEA",
                     "XPL", "ZKC", "BARD", "FF", "EDEN", "ASTER", "TURTLE", "SOMI", "PUMP", "BREV", "EUL"}
MIN_QUOTE_VOLUME_USD = 50_000_000  # 24h volume below this: "Low liquidity: no signal"
SYMBOL_PATTERN = r"^[A-Z0-9]{2,15}USDT$"

# ---------------------------------------------------------------- labels (6.3)
ATR_PERIOD = 14
BARRIER_ATR_MULT = 1.5   # R = 1.5 x ATR
HORIZON_HOURS = 4        # for 1h candles. 4h candles use HORIZON_HOURS_BY_INTERVAL
# A 4h horizon on 4h candles would be a single candle, so each candle size
# gets its own horizon (4 candles ahead in both cases).
HORIZON_HOURS_BY_INTERVAL = {"1h": HORIZON_HOURS, "4h": 16}
CADENCE_HOURS = 4        # calls are made every 4h (analyze.yml), the backtest does the same

# ---------------------------------------------------------------- call logic (6.5)
CALL_MIN_PROB = 0.55
CALL_MIN_MARGIN = 0.15
CONF_BUCKETS = [0.55, 0.60, 0.65, 0.70, 1.01]   # edges for confidence buckets
MIN_BUCKET_TRADES = 20   # fewer trades than this in a bucket: use the overall hit rate

# ---------------------------------------------------------------- levels (6.6)
SWING_LOOKBACK = 300
FRACTAL_SIDE = 2            # 5-bar fractal = 2 candles each side
CLUSTER_ATR = 0.5
CLUSTER_MIN_TOUCHES = 2
STOP_BUFFER_ATR = 0.2
STOP_MIN_ATR = 1.0
STOP_MAX_ATR = 3.0
STOP_FALLBACK_ATR = 1.5
TP_R_MULTIPLES = [1.0, 1.5, 2.0, 3.0, 4.0]
TP_SNAP_ATR = 0.3
TP_SNAP_OFFSET_ATR = 0.05

# ---------------------------------------------------------------- risk and safety (6.8, 6.9)
RISK_PCT = 0.01
LOSS_LIMIT_STREAK = 3
PAUSE_HOURS = 48
MAX_POSITION_PCT = 1.0   # spot, no leverage: a position can't be bigger than the balance
DEFAULT_START_BALANCE_USD = 1000.0

# ---------------------------------------------------------------- costs (7)
FEE_RATE = 0.001     # 0.1% per side: Binance and Bitget spot standard fee
SLIPPAGE = 0.0005    # 0.05% per fill

# ---------------------------------------------------------------- backtest (7)
TRAIN_MONTHS = 18
TEST_MONTHS = 1
CALIB_MONTHS = 3            # last 3 training months are kept apart to calibrate probabilities
CALIBRATION = "sigmoid"     # "isotonic" or "sigmoid" (spec 6.4). sigmoid gave more honest confidence in the backtest
# Gap between training data and the data it is tested on. Labels and trades
# look up to 72h ahead, so without this gap the test would "see" the future.
PURGE_HOURS = 72
HISTORY_START = "2021-01"   # first month to download

# --- Extra information tested in the exam (kairos/feature_trial.py) ---
# Whole-market mood: how many big coins are in an uptrend right now. Coins
# with a long history on Binance, so the exam can use them from 2021 on.
# One coin missing for a while is fine: the mood uses the coins it has.
MARKET_BASKET = ["BTCUSDT", "ETHUSDT", "BNBUSDT", "SOLUSDT", "XRPUSDT", "ADAUSDT", "DOGEUSDT",
                 "TRXUSDT", "LTCUSDT", "LINKUSDT", "DOTUSDT", "AVAXUSDT", "BCHUSDT", "ATOMUSDT",
                 "ETCUSDT", "XLMUSDT", "FILUSDT", "UNIUSDT", "NEARUSDT", "AAVEUSDT"]
MARKET_MIN_COINS = 10       # fewer coins than this at a moment: no mood value (too few to mean much)
# Fear & Greed index (free, no key, one number per day, 0 = extreme fear, 100 = extreme greed)
FNG_URL = "https://api.alternative.me/fng/"
# Each day's number comes out at about 00:00 UTC. Kairos uses a number only
# from 1 hour after that, so the exam never "knows" one before it was public.
FNG_LAG_HOURS = 1
FNG_MAX_AGE_DAYS = 3        # a number older than this (the site was down) counts as missing
BOOTSTRAP_SAMPLES = 2000    # for the expectancy range

# LightGBM settings. Market data is noisy, so the trees are kept small and
# need many samples per leaf: that makes the model less likely to memorize noise.
LGBM_PARAMS = {
    "objective": "multiclass",
    "num_class": 3,
    "learning_rate": 0.03,
    "n_estimators": 250,
    "num_leaves": 15,
    "min_child_samples": 300,
    "subsample": 0.8,
    "subsample_freq": 1,
    "colsample_bytree": 0.8,
    "reg_lambda": 5.0,
    "random_state": 42,
    "deterministic": True,
    "force_row_wise": True,
    "verbose": -1,
}

# ---------------------------------------------------------------- paper trading (8)
TP_EXIT_FRACTIONS = [0.30, 0.25, 0.20, 0.15, 0.10]
TIME_STOP_HOURS = 72
MIN_TRADES_FOR_CONCLUSIONS = 30

# ---------------------------------------------------------------- news (9)
NEWS_MAX_ITEMS = 10
NEWS_DEDUPE_JACCARD = 0.8

# ---------------------------------------------------------------- news brake (safety)
# Big bad news about a coin stops a buy: a PUMP call becomes SKIP. It can only make
# Kairos more careful, never more eager. The AI rates the headlines; these rules decide.
# It can't be tested on past prices (no free news archive), so every time it fires is
# saved and scored later: did it save Kairos from a loss, or make it miss a win?
NEWS_BRAKE_MIN_IMPORTANCE = 4                   # 1 (minor) to 5 (huge)
NEWS_BRAKE_MAX_SENTIMENT = -0.6                 # -1 (very bad) to 1 (very good)
NEWS_BRAKE_TYPES = ("hack", "regulation", "listing")   # "listing" + very bad = a delisting
NEWS_BRAKE_HOURS = 24                           # only fresh headlines

# ---------------------------------------------------------------- news watch (warning only)
# Every hour: new headlines about coins in open trades, yours and Kairos's, so big news
# between the 4-hour checks isn't missed. It only warns on the dashboard; it never sells.
# The AI rates the headlines; these rules decide what is worth a warning.
NEWS_WATCH_FRESH_HOURS = 6        # headlines from the last 6 hours (feeds can list news late)
NEWS_WATCH_MIN_IMPORTANCE = 4     # same bar as the news brake: only big news
NEWS_WATCH_BAD = -0.5             # sentiment at or below this: bad news (a bit wider than the brake: it only warns)
NEWS_WATCH_GOOD = 0.5             # sentiment at or above this: good news
NEWS_WATCH_MAX_HEADLINES = 30     # per hour, so one AI request stays small (free limits)
NEWS_WATCH_KEEP_DAYS = 14         # scored headlines are kept this long so none is scored twice

# ---------------------------------------------------------------- hot coins
# Hourly: big coins that are in the news AND traded much more than usual.
# Code picks them; the AI only writes a short "why it's in the news" line.
HOT_MAX_COINS = 5
HOT_MIN_QUOTE_VOLUME_USD = MIN_QUOTE_VOLUME_USD   # big coins only, the same rule as Kairos's calls
HOT_MIN_NEWS = 2              # headlines naming the coin in the last 24 hours
HOT_MIN_VOLUME_RATIO = 1.5    # traded at least 1.5 times its usual day
HOT_VOLUME_DAYS = 14          # "usual day" = the middle value of the last 14 days
HOT_MAX_RATIO_IN_SCORE = 5.0  # a 20x volume day doesn't need to beat everything
HOT_MAX_NEWS_IN_SCORE = 10
HOT_WHY_MAX_AGE_HOURS = 6     # the AI rewrites a coin's line after this long
HOT_SCORE_AFTER_HOURS = 24    # scoreboard: price change this long after a coin was listed
HOT_GENERAL_NEWS_QUERY = "cryptocurrency when:1d"
# Not real "coins" for this list: stablecoins (worth $1), gold, and wrapped copies
HOT_EXCLUDED = {"USDC", "FDUSD", "TUSD", "USDP", "DAI", "BUSD", "EUR", "EURI", "AEUR", "USDE", "PYUSD",
                "XUSD", "RLUSD", "USD1", "BFUSD", "USDS", "PAXG", "XAUT", "WBTC", "WBETH", "BNSOL", "STETH"}
