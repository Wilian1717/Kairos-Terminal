"""Drop near-duplicate headlines (spec 9.1).

The same story shows up on many sites with slightly different titles. We
compare word sets: if two titles share 80% or more of their words (Jaccard
similarity), we keep only the newer one.
"""

from __future__ import annotations

import re

from kairos import config

_WORD = re.compile(r"[a-z0-9]+")


def words(title: str) -> set[str]:
    return set(_WORD.findall(title.lower()))


def jaccard(a: set[str], b: set[str]) -> float:
    if not a or not b:
        return 0.0
    return len(a & b) / len(a | b)


def dedupe(items: list[dict], threshold: float = config.NEWS_DEDUPE_JACCARD) -> list[dict]:
    """items must be sorted newest first; the first copy of a story wins."""
    kept: list[dict] = []
    kept_words: list[set[str]] = []
    for it in items:
        w = words(it["title"])
        if any(jaccard(w, k) >= threshold for k in kept_words):
            continue
        kept.append(it)
        kept_words.append(w)
    return kept
