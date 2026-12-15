"""Small HTTP helper with retry and backoff (spec section 5).

Every outside call goes through here so retry rules are the same everywhere.
"""

from __future__ import annotations

import time

import httpx

from kairos import config

USER_AGENT = "kairos-terminal/1.0"


def get(url: str, *, params: dict | None = None, headers: dict | None = None,
        retries: int = config.HTTP_RETRIES) -> httpx.Response:
    """GET with exponential backoff. Raises the last error if all tries fail."""
    hdrs = {"User-Agent": USER_AGENT, **(headers or {})}
    last_error: Exception | None = None
    for attempt in range(retries):
        try:
            resp = httpx.get(url, params=params, headers=hdrs,
                             timeout=config.HTTP_TIMEOUT_S, follow_redirects=True)
            # 429 / 5xx are worth retrying, 4xx (like a bad token) are not
            if resp.status_code == 429 or resp.status_code >= 500:
                raise httpx.HTTPStatusError(f"HTTP {resp.status_code}", request=resp.request, response=resp)
            resp.raise_for_status()
            return resp
        except (httpx.TransportError, httpx.HTTPStatusError) as e:
            last_error = e
            status = getattr(getattr(e, "response", None), "status_code", None)
            if status is not None and status < 500 and status != 429:
                break  # client error: retrying won't help
            time.sleep(2 ** attempt)  # 1s, 2s, 4s
    assert last_error is not None
    raise last_error


def post(url: str, *, json: dict, headers: dict | None = None,
         retries: int = config.HTTP_RETRIES) -> httpx.Response:
    hdrs = {"User-Agent": USER_AGENT, **(headers or {})}
    last_error: Exception | None = None
    for attempt in range(retries):
        try:
            resp = httpx.post(url, json=json, headers=hdrs, timeout=60)
            if resp.status_code == 429 or resp.status_code >= 500:
                raise httpx.HTTPStatusError(f"HTTP {resp.status_code}", request=resp.request, response=resp)
            resp.raise_for_status()
            return resp
        except (httpx.TransportError, httpx.HTTPStatusError) as e:
            last_error = e
            status = getattr(getattr(e, "response", None), "status_code", None)
            if status is not None and status < 500 and status != 429:
                break
            time.sleep(2 ** attempt)
    assert last_error is not None
    raise last_error
