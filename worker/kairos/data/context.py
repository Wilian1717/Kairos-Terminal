"""Downloads for the whole-market information (see features.market_mood and fng_features).

Fear & Greed comes from alternative.me: free, no key, one number per day since 2018.
"""

from __future__ import annotations

import pandas as pd

from kairos import config, http


def load_fng(limit: int = 0) -> pd.Series:
    """Daily Fear & Greed values (0-100), oldest first, indexed by day (UTC).

    limit=0: every day since Feb 2018 (for the exam); a small limit for live checks.
    """
    resp = http.get(config.FNG_URL, params={"limit": limit, "format": "json"})
    rows = resp.json().get("data") or []
    values = {pd.Timestamp(int(r["timestamp"]), unit="s", tz="UTC"): float(r["value"]) for r in rows}
    return pd.Series(values, dtype=float).sort_index()
