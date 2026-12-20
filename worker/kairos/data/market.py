"""Market data behind one interface (spec section 5).

The rest of the code only talks to `MarketData`. If Binance gets blocked,
write another provider class with the same methods and change
config.MARKET_DATA_PROVIDER. Nothing else needs to change.
"""

from __future__ import annotations

import io
import time
import zipfile
from abc import ABC, abstractmethod

import pandas as pd

from kairos import config, http

# Binance sends 12 fields per candle; we keep the first 10. Field 9 is the
# "taker buy volume": the part of the volume where buyers were in a hurry
# (they bought at the sellers' price). Compared with the full volume it shows
# who pushed harder in that hour, buyers or sellers.
CANDLE_COLUMNS = ["open_time", "open", "high", "low", "close", "volume", "close_time", "quote_volume",
                  "trades", "taker_buy_volume"]


class MarketData(ABC):
    @abstractmethod
    def klines(self, symbol: str, interval: str = "1h", limit: int = 1000) -> pd.DataFrame:
        """Recent CLOSED candles, oldest first. Index = candle open time (UTC)."""

    @abstractmethod
    def klines_since(self, symbol: str, interval: str, start: pd.Timestamp) -> pd.DataFrame:
        """All CLOSED candles from `start` until now (pages through the API)."""

    @abstractmethod
    def price_at(self, symbol: str, when: pd.Timestamp) -> float | None:
        """Price at one moment: the open of the 1-minute candle that holds `when`."""

    @abstractmethod
    def quote_volume_24h(self, symbol: str) -> float:
        """24h traded volume in USDT, for the big-coins filter."""

    @abstractmethod
    def tickers_24h(self) -> list[dict]:
        """Every coin's last 24 hours in one request: symbol, price, change_24h, quote_volume."""

    @abstractmethod
    def klines_range(self, symbol: str, interval: str, start: pd.Timestamp, end: pd.Timestamp) -> pd.DataFrame:
        """CLOSED candles that start at or after `start` and finish by `end`."""

    @abstractmethod
    def history_month(self, symbol: str, interval: str, year: int, month: int) -> pd.DataFrame | None:
        """All candles of one month, or None if that month doesn't exist."""


def _to_utc(ts: pd.Series) -> pd.Series:
    """Binance spot files from 2025 use microseconds, older ones milliseconds.

    A millisecond timestamp today is ~1.7e12, a microsecond one ~1.7e15,
    so anything above 1e14 must be microseconds.
    """
    ts = ts.astype("int64")
    ts = ts.where(ts < 10**14, ts // 1000)
    return pd.to_datetime(ts, unit="ms", utc=True)


def _frame(rows: list) -> pd.DataFrame:
    width = len(CANDLE_COLUMNS)
    # A shorter row (an old file or a test) gets empty values for the missing fields
    df = pd.DataFrame([list(r[:width]) + [None] * (width - len(r[:width])) for r in rows], columns=CANDLE_COLUMNS)
    for col in ["open", "high", "low", "close", "volume", "quote_volume"]:
        df[col] = df[col].astype(float)
    for col in ["trades", "taker_buy_volume"]:
        df[col] = pd.to_numeric(df[col], errors="coerce")
    df["open_time"] = _to_utc(df["open_time"])
    df["close_time"] = _to_utc(df["close_time"])
    return df.set_index("open_time").sort_index()


class BinanceData(MarketData):
    def klines(self, symbol: str, interval: str = "1h", limit: int = 1000) -> pd.DataFrame:
        resp = http.get(f"{config.BINANCE_API_URL}/klines",
                        params={"symbol": symbol, "interval": interval, "limit": limit})
        df = _frame(resp.json())
        # Drop the candle that is still forming: we only ever use closed candles (6.1)
        now = pd.Timestamp(time.time(), unit="s", tz="UTC")
        return df[df["close_time"] < now]

    def klines_since(self, symbol: str, interval: str, start: pd.Timestamp) -> pd.DataFrame:
        frames = []
        start_ms = int(start.timestamp() * 1000)
        now = pd.Timestamp(time.time(), unit="s", tz="UTC")
        while True:
            resp = http.get(f"{config.BINANCE_API_URL}/klines",
                            params={"symbol": symbol, "interval": interval,
                                    "startTime": start_ms, "limit": 1000})
            rows = resp.json()
            if not rows:
                break
            frames.append(_frame(rows))
            if len(rows) < 1000:
                break
            start_ms = int(rows[-1][0]) + 1  # next page starts after the last candle
        if not frames:
            return _frame([])
        df = pd.concat(frames)
        df = df[~df.index.duplicated(keep="last")].sort_index()
        return df[df["close_time"] < now]

    def price_at(self, symbol: str, when: pd.Timestamp) -> float | None:
        # Used for "Sell now": ask for just the one minute when the button was pressed
        start_ms = int(when.floor("min").timestamp() * 1000)
        rows = http.get(f"{config.BINANCE_API_URL}/klines",
                        params={"symbol": symbol, "interval": "1m", "startTime": start_ms, "limit": 1}).json()
        return float(rows[0][1]) if rows else None

    def quote_volume_24h(self, symbol: str) -> float:
        resp = http.get(f"{config.BINANCE_API_URL}/ticker/24hr", params={"symbol": symbol})
        return float(resp.json()["quoteVolume"])

    def tickers_24h(self) -> list[dict]:
        rows = http.get(f"{config.BINANCE_API_URL}/ticker/24hr", params={"type": "MINI"}).json()
        out = []
        for r in rows:
            first, last = float(r["openPrice"]), float(r["lastPrice"])
            out.append({"symbol": r["symbol"], "price": last,
                        "change_24h": (last / first - 1) if first > 0 else None,
                        "quote_volume": float(r["quoteVolume"])})
        return out

    def klines_range(self, symbol: str, interval: str, start: pd.Timestamp, end: pd.Timestamp) -> pd.DataFrame:
        df = self.klines_since(symbol, interval, start)
        return df[(df.index >= start) & (df["close_time"] < end)]

    def history_month(self, symbol: str, interval: str, year: int, month: int) -> pd.DataFrame | None:
        name = f"{symbol}-{interval}-{year}-{month:02d}"
        url = f"{config.BINANCE_HISTORY_URL}/{symbol}/{interval}/{name}.zip"
        try:
            resp = http.get(url)
        except Exception:
            return None  # month not published (yet)
        with zipfile.ZipFile(io.BytesIO(resp.content)) as zf:
            raw = zf.read(zf.namelist()[0]).decode()
        rows = [line.split(",") for line in raw.strip().splitlines()]
        if rows and not rows[0][0].isdigit():  # some files have a header row
            rows = rows[1:]
        return _frame(rows)


def get_provider() -> MarketData:
    providers = {"binance": BinanceData}
    return providers[config.MARKET_DATA_PROVIDER]()
