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
BASE_INTERVAL = "1h"
WATCHLIST = ["BTCUSDT", "ETHUSDT", "SOLUSDT", "BNBUSDT", "XRPUSDT"]
MIN_QUOTE_VOLUME_USD = 50_000_000  # 24h volume below this: "Low liquidity: no signal"
SYMBOL_PATTERN = r"^[A-Z0-9]{2,15}USDT$"

# ---------------------------------------------------------------- labels (6.3)
ATR_PERIOD = 14
BARRIER_ATR_MULT = 1.5   # R = 1.5 x ATR
HORIZON_HOURS = 4

# ---------------------------------------------------------------- call logic (6.5)
CALL_MIN_PROB = 0.55
CALL_MIN_MARGIN = 0.15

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

# ---------------------------------------------------------------- costs (7)
FEE_RATE = 0.001     # 0.1% per side: Binance and Bitget spot standard fee
SLIPPAGE = 0.0005    # 0.05% per fill

# ---------------------------------------------------------------- backtest (7)
TRAIN_MONTHS = 18
TEST_MONTHS = 1
HISTORY_START = "2021-01"   # first month to download

# ---------------------------------------------------------------- paper trading (8)
TP_EXIT_FRACTIONS = [0.30, 0.25, 0.20, 0.15, 0.10]
TIME_STOP_HOURS = 72
MIN_TRADES_FOR_CONCLUSIONS = 30

# ---------------------------------------------------------------- news (9)
NEWS_MAX_ITEMS = 10
NEWS_DEDUPE_JACCARD = 0.8
