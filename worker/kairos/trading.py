"""Trade rules shared by the backtest and the paper trader (spec 7 and 8).

Both call simulate_trade(), so a backtest trade and a paper trade can never
follow different rules. The paper trader replays every open trade from its
start each hour, which also means a late or skipped GitHub run can't make
it miss a stop.
"""

from __future__ import annotations

from dataclasses import dataclass, field

import pandas as pd

from kairos import config

HOUR = pd.Timedelta(hours=1)
MINUTE = pd.Timedelta(minutes=1)


@dataclass
class TradeResult:
    status: str                       # 'open' or 'closed'
    fills: list = field(default_factory=list)
    exit_reason: str | None = None    # 'stop', 'breakeven', 'tp5' (every target), 'time', 'manual'
    closed_at: pd.Timestamp | None = None
    tp_hits: list = field(default_factory=lambda: [False] * 5)
    r_multiple: float | None = None   # profit in units of R (entry - stop), after costs
    pnl_pct: float | None = None      # profit as % of the money put into the trade
    remaining: float = 1.0            # share of the position still held


def simulate_trade(opened_at: pd.Timestamp, entry: float, stop: float, tps: list[float],
                   candles_1h: pd.DataFrame, fee_rate: float = config.FEE_RATE,
                   slippage: float = config.SLIPPAGE,
                   fractions: list[float] | None = None,
                   time_stop_hours: int | None = config.TIME_STOP_HOURS,
                   close_at: pd.Timestamp | None = None,
                   close_price: float | None = None,
                   limit_entry: bool = False,
                   first_minutes: pd.DataFrame | None = None) -> TradeResult:
    """Replay one long trade on closed 1h candles that start at or after `opened_at`.

    Rules (spec 8): sell 30/25/20/15/10% at TP1..TP5, move the stop to the
    entry after TP1, close the rest at the stop or after 72 hours. If one
    candle touches both the stop and a TP, the stop counts first. Every fill
    pays the fee and loses the slippage.

    Your own practice trades use the same rules, with three options:
    - fewer targets (1 to 5) and your own split of how much to sell at each
    - time_stop_hours=None: no time limit
    - close_at/close_price: you pressed "Sell now" at close_at, so whatever is
      still held is sold at close_price (candles after that moment are ignored)
    - limit_entry: a "buy at a price" order filled at exactly `entry` (no slippage on the buy)
    - first_minutes: 1-minute candles from the start until the next full hour, for
      trades that start in the middle of an hour (yours). Without them the replay
      starts at the next full hour, like Kairos's own trades.
    """
    if fractions is None:
        fractions = config.TP_EXIT_FRACTIONS if len(tps) == len(config.TP_EXIT_FRACTIONS) \
            else [1 / len(tps)] * len(tps)   # fewer targets: sell an equal share at each
    entry_fill = entry if limit_entry else entry * (1 + slippage)   # a market buy pays a bit more
    cost = entry_fill * (1 + fee_rate)             # money spent per coin, fee included
    res = TradeResult(status="open", tp_hits=[False] * len(tps))
    res.fills.append({"time": opened_at.isoformat(), "kind": "entry", "price": entry_fill,
                      "frac": 1.0, "fee": entry_fill * fee_rate})
    proceeds = 0.0                                  # money received per coin bought
    cur_stop = stop
    deadline = None if time_stop_hours is None else opened_at + pd.Timedelta(hours=time_stop_hours)

    def sell(t, kind, price, frac):
        nonlocal proceeds
        px = price * (1 - slippage)                 # we sell a bit lower than planned
        proceeds += frac * px * (1 - fee_rate)
        res.remaining -= frac
        res.fills.append({"time": t.isoformat(), "kind": kind, "price": px, "frac": frac,
                          "fee": frac * px * fee_rate})

    def close(t, reason):
        res.status, res.exit_reason, res.closed_at = "closed", reason, t
        res.remaining = max(0.0, res.remaining)

    # (start, end, open, high, low, close) of every candle to replay, oldest first
    rows = []
    hour_start = opened_at.ceil("h")
    if first_minutes is not None and len(first_minutes):
        m = first_minutes[(first_minutes.index >= opened_at) & (first_minutes.index + MINUTE <= hour_start)]
        rows += [(t, t + MINUTE, o, h, lo, c) for t, o, h, lo, c in
                 zip(m.index, m["open"], m["high"], m["low"], m["close"])]
    bars = candles_1h[candles_1h.index >= hour_start]
    rows += [(t, t + HOUR, o, h, lo, c) for t, o, h, lo, c in
             zip(bars.index, bars["open"], bars["high"], bars["low"], bars["close"])]
    if close_at is not None:
        rows = [r for r in rows if r[1] <= close_at]   # only candles that finished before "Sell now"
    for t, bar_end, o, h, lo, c in rows:
        # 1) Stop first (conservative). If the candle opened below the stop, we get the open.
        if lo <= cur_stop:
            sell(bar_end, "breakeven" if res.tp_hits[0] else "stop", min(cur_stop, o), res.remaining)
            close(bar_end, "breakeven" if res.tp_hits[0] else "stop")
            break
        # 2) Take profits, in order
        new_tp1 = False
        for i, tp in enumerate(tps):
            if not res.tp_hits[i] and h >= tp:
                res.tp_hits[i] = True
                sell(bar_end, f"tp{i + 1}", tp, fractions[i])
                if i == 0:
                    cur_stop = max(cur_stop, entry)  # break-even after TP1
                    new_tp1 = True
        if all(res.tp_hits):
            close(bar_end, "tp5")
            break
        # TP1 and a dip back to the entry in the same candle: assume the dip came after
        if new_tp1 and lo <= cur_stop:
            sell(bar_end, "breakeven", cur_stop, res.remaining)
            close(bar_end, "breakeven")
            break
        # 3) Time stop
        if deadline is not None and bar_end >= deadline:
            sell(bar_end, "time", c, res.remaining)
            close(bar_end, "time")
            break

    # 4) "Sell now": sell whatever is left at the price of that moment
    if res.status == "open" and close_at is not None and close_price is not None:
        sell(close_at, "manual", close_price, res.remaining)
        close(close_at, "manual")

    if res.status == "closed":
        res.r_multiple = (proceeds - cost) / (entry - stop)
        res.pnl_pct = (proceeds - cost) / cost
    return res


def pause_until(closed_trades: list[tuple[pd.Timestamp, float]],
                limit: int = config.LOSS_LIMIT_STREAK,
                hours: int = config.PAUSE_HOURS) -> pd.Timestamp | None:
    """Loss limit (6.9): after `limit` losing trades in a row, pause for `hours`.

    closed_trades: (closed_at, r_multiple) sorted by closed_at. The streak
    starts again from zero after each pause.
    """
    streak = 0
    until = None
    for closed_at, r in closed_trades:
        if r < 0:
            streak += 1
            if streak >= limit:
                until = closed_at + pd.Timedelta(hours=hours)
                streak = 0
        else:
            streak = 0
    return until
