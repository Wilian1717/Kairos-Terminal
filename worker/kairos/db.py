"""Supabase access for the worker (spec section 11).

A tiny client for Supabase's REST API (PostgREST) and Storage, built on
httpx. It uses the secret key, which can bypass Row Level Security, so it
only ever runs inside GitHub Actions or on your own laptop.
Every row the worker writes gets owner_id = OWNER_USER_ID.
"""

from __future__ import annotations

import json
import math
import os
from typing import Any

import httpx
import pandas as pd

from kairos import config


class DB:
    def __init__(self, url: str = config.SUPABASE_URL, key: str = config.SUPABASE_SERVICE_ROLE_KEY,
                 owner_id: str = config.OWNER_USER_ID):
        if not (url and key and owner_id):
            raise RuntimeError("SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY and OWNER_USER_ID must be set")
        self.base = url.rstrip("/")
        self.owner_id = owner_id
        headers = {"apikey": key}
        if key.startswith("eyJ"):  # old-style JWT keys also go in the Authorization header
            headers["Authorization"] = f"Bearer {key}"
        self.client = httpx.Client(headers=headers, timeout=60)

    # ------------------------------------------------------------ helpers

    @staticmethod
    def _clean(value: Any) -> Any:
        """Make values JSON-safe: timestamps to text, numpy numbers to Python, NaN to null."""
        if isinstance(value, dict):
            return {k: DB._clean(v) for k, v in value.items()}
        if isinstance(value, (list, tuple)):
            return [DB._clean(v) for v in value]
        if isinstance(value, float):
            return None if math.isnan(value) or math.isinf(value) else value
        if isinstance(value, (str, int, bool)) or value is None:
            return value
        return DB._clean(_json_default(value))

    def _check(self, resp: httpx.Response) -> Any:
        if resp.status_code >= 400:
            raise RuntimeError(f"Supabase {resp.status_code}: {resp.text[:300]}")
        return resp.json() if resp.content else None

    # ------------------------------------------------------------ tables

    def select(self, table: str, filters: dict | None = None, select: str = "*",
               order: str | None = None, limit: int | None = None) -> list[dict]:
        """filters use PostgREST syntax, like {"symbol": "eq.SOLUSDT", "status": "eq.open"}."""
        params = {"select": select, **(filters or {})}
        if order:
            params["order"] = order
        if limit:
            params["limit"] = str(limit)
        return self._check(self.client.get(f"{self.base}/rest/v1/{table}", params=params))

    def insert(self, table: str, rows: dict | list[dict], upsert: bool = False,
               on_conflict: str | None = None) -> list[dict]:
        rows = rows if isinstance(rows, list) else [rows]
        if not rows:
            return []
        rows = [{"owner_id": self.owner_id, **self._clean(r)} for r in rows]
        prefer = "return=representation"
        if upsert:
            prefer += ",resolution=merge-duplicates"
        params = {"on_conflict": on_conflict} if on_conflict else None
        return self._check(self.client.post(f"{self.base}/rest/v1/{table}", json=rows, params=params,
                                            headers={"Prefer": prefer}))

    def update(self, table: str, filters: dict, values: dict) -> list[dict]:
        if not filters:
            raise ValueError("update without filters would change every row")
        return self._check(self.client.patch(f"{self.base}/rest/v1/{table}", params=filters,
                                             json=self._clean(values),
                                             headers={"Prefer": "return=representation"}))

    def delete(self, table: str, filters: dict) -> None:
        if not filters:
            raise ValueError("delete without filters would remove every row")
        self._check(self.client.delete(f"{self.base}/rest/v1/{table}", params=filters))

    # ------------------------------------------------------------ storage

    def upload(self, bucket: str, path: str, data: bytes, content_type: str = "application/json") -> None:
        resp = self.client.post(f"{self.base}/storage/v1/object/{bucket}/{path}", content=data,
                                headers={"Content-Type": content_type, "x-upsert": "true"})
        self._check(resp)

    def download(self, bucket: str, path: str) -> bytes:
        resp = self.client.get(f"{self.base}/storage/v1/object/{bucket}/{path}")
        if resp.status_code >= 400:
            raise RuntimeError(f"Storage {resp.status_code}: {resp.text[:200]}")
        return resp.content

    def remove(self, bucket: str, paths: list[str]) -> None:
        self._check(self.client.request("DELETE", f"{self.base}/storage/v1/object/{bucket}",
                                        json={"prefixes": paths}))

    # ------------------------------------------------------------ run log (heartbeat)

    def start_run(self, workflow: str) -> str:
        # Same clock for start and finish (the database clock can differ by a second)
        return self.insert("runs", {"workflow": workflow, "status": "running", "started_at": now_iso()})[0]["id"]

    def finish_run(self, run_id: str, status: str, details: dict | None = None) -> None:
        self.update("runs", {"id": f"eq.{run_id}"},
                    {"status": status, "finished_at": now_iso(), "details": details or {}})

    def backup_run_not_needed(self, workflow: str, minutes: int) -> bool:
        """True when GitHub's own timer started this run (it is only the backup now),
        but the Supabase timer already did the same job less than `minutes` ago."""
        if os.environ.get("GITHUB_EVENT_NAME") != "schedule":
            return False
        since = (pd.Timestamp.now(tz="UTC") - pd.Timedelta(minutes=minutes)).isoformat()
        return bool(self.select("runs", {"workflow": f"eq.{workflow}", "status": "eq.ok",
                                         "started_at": f"gte.{since}"}, select="id", limit=1))


def _json_default(o):
    if isinstance(o, (pd.Timestamp,)):
        return o.isoformat()
    if hasattr(o, "isoformat"):
        return o.isoformat()
    if hasattr(o, "item"):  # numpy number
        return o.item()
    if isinstance(o, set):
        return list(o)
    raise TypeError(f"not JSON serializable: {type(o)}")


def now_iso() -> str:
    return pd.Timestamp.now(tz="UTC").isoformat()
