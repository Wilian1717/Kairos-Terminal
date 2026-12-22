"""AI explanations (spec 9.2). Code does the math, AI does the talking.

The AI only gets numbers we computed, must answer in strict JSON, and every
number it writes is checked against the input: a sentence with a number we
didn't give it is dropped. If anything fails, the report is saved without AI
text (ai_ok = false) and all numbers still show.
"""

from __future__ import annotations

import json
import re
import time
from typing import Literal

from pydantic import BaseModel, Field, ValidationError

from kairos import config, http

SYSTEM_PROMPT = """You explain crypto chart analysis to a beginner, in simple English.
The reader is new to trading and doesn't know trading words.
Rules:
- Use everyday words. Avoid jargon like bullish, bearish, momentum, EMA, RSI, ATR,
  liquidity or consolidation. Say "the price is rising", "the average price line",
  "a floor where the price often bounced" (support), "a ceiling where it often
  turned down" (resistance) instead.
- Use ONLY the data in the user message. Never invent prices, levels, dates or facts.
- Never promise profit. Talk about likelihood, not certainty.
- Max 3 short sentences per text field. No em dashes.
- Copy numbers exactly as given (you may round prices to fewer decimals).
- Reply with ONE JSON object and nothing else."""

NEWS_TYPES = ("listing", "hack", "regulation", "partnership", "macro", "other")


class NewsTag(BaseModel):
    id: str
    sentiment: float = Field(ge=-1.0, le=1.0)
    importance: int = Field(ge=1, le=5)
    type: Literal["listing", "hack", "regulation", "partnership", "macro", "other"] = "other"


class AIOutput(BaseModel):
    chart_explanation: str = ""
    news_summary: str = ""
    news: list[NewsTag] = []
    risk_notes: list[str] = []


class _RawOutput(BaseModel):
    """Strict shape of the reply. Headline tags are checked one by one afterwards,
    so one bad tag is dropped instead of throwing away the whole explanation."""
    chart_explanation: str
    news_summary: str
    news: list[dict] = []
    risk_notes: list[str] = []


REPORT_SCHEMA = {
    "type": "object",
    "properties": {
        "chart_explanation": {"type": "string"},
        "news_summary": {"type": "string"},
        "news": {"type": "array", "items": {
            "type": "object",
            "properties": {
                "id": {"type": "string"},
                "sentiment": {"type": "number", "description": "-1.0 (very bad) to 1.0 (very good)"},
                "importance": {"type": "integer", "description": "1 (minor) to 5 (huge)"},
                "type": {"type": "string", "enum": list(NEWS_TYPES)},
            },
            "required": ["id", "sentiment", "importance", "type"],
        }},
        "risk_notes": {"type": "array", "items": {"type": "string"}},
    },
    "required": ["chart_explanation", "news_summary", "news", "risk_notes"],
}
WHY_SCHEMA = {"type": "object", "properties": {"why": {"type": "string"}}, "required": ["why"]}
HOT_SCHEMA = {
    "type": "object",
    "properties": {"coins": {"type": "array", "items": {
        "type": "object",
        "properties": {"coin": {"type": "string"}, "why": {"type": "string"}},
        "required": ["coin", "why"],
    }}},
    "required": ["coins"],
}
SUMMARY_SCHEMA = {"type": "object", "properties": {"summary": {"type": "string"}}, "required": ["summary"]}

last_error: str | None = None   # why the last AI call failed (stored in the private run log)


# ---------------------------------------------------------------- HTTP

_last_call = 0.0


def chat(messages: list[dict], schema: dict | None = None, max_tokens: int = 1200) -> str:
    """One chat completion that must return JSON. Raises on any failure (callers fall back).

    With a schema, Gemini's structured output forces the right fields and types.
    """
    global _last_call
    if not config.GEMINI_API_KEY:
        raise RuntimeError("GEMINI_API_KEY not set")
    wait = 4.0 - (time.time() - _last_call)   # stay well under the free per-minute limit
    if wait > 0:
        time.sleep(wait)
    body = {"model": config.AI_MODEL, "messages": messages, "temperature": 0.2, "max_tokens": max_tokens}
    body["response_format"] = ({"type": "json_schema", "json_schema": {"name": "kairos", "schema": schema}}
                               if schema else {"type": "json_object"})
    try:
        resp = http.post(config.AI_URL, json=body,
                         headers={"Authorization": f"Bearer {config.GEMINI_API_KEY}"}, retries=2)
    finally:
        _last_call = time.time()
    return resp.json()["choices"][0]["message"]["content"] or ""


def _fail(e: Exception) -> None:
    global last_error
    last_error = f"{type(e).__name__}: {str(e)[:200]}"


def parse_json(text: str) -> dict:
    text = text.strip()
    text = re.sub(r"^```(?:json)?\s*|\s*```$", "", text)  # some models wrap JSON in code fences
    start, end = text.find("{"), text.rfind("}")
    return json.loads(text[start:end + 1])


# ---------------------------------------------------------------- number guard

_NUM_IN_TEXT = re.compile(r"(?<![A-Za-z0-9_.])[-+]?\$?(\d[\d,]*(?:\.\d+)?)")
_NUM_ANY = re.compile(r"\d+(?:\.\d+)?")
_SENTENCE = re.compile(r"(?<=[.!?])\s+(?=[A-Z0-9\"'(])")


def allowed_numbers(payload) -> set[float]:
    """Every number that appears anywhere in the input (values, keys, headlines)."""
    text = json.dumps(payload)
    nums = {float(x) for x in _NUM_ANY.findall(text)}
    for x in list(nums):
        nums.add(round(x * 100, 6))   # 0.035 may be written as 3.5%
    nums.update(range(0, 11))         # small counting words like "2 levels"
    return nums


def number_ok(token: str, allowed: set[float]) -> bool:
    raw = token.replace(",", "")
    try:
        value = float(raw)
    except ValueError:
        return True
    decimals = len(raw.split(".")[1]) if "." in raw else 0
    # "98,765" is fine for 98765.43: allow any rounding to the decimals the AI wrote
    tol = 0.5 * 10 ** (-decimals) + 1e-9
    return any(abs(a - value) <= tol for a in allowed)


def guard_text(text: str, allowed: set[float]) -> str:
    """Drop every sentence that contains a number not found in the input."""
    if not text:
        return ""
    text = text.replace(" — ", ", ").replace("—", ", ").replace(" – ", ", ")  # no em dashes in the UI
    kept = []
    for sentence in _SENTENCE.split(text.strip()):
        if all(number_ok(m.group(1), allowed) for m in _NUM_IN_TEXT.finditer(sentence)):
            kept.append(sentence)
    return " ".join(kept).strip()


# ---------------------------------------------------------------- report explanation

def _r(x, d=2):
    return None if x is None else round(float(x), d)


def build_payload(report: dict, news: list[dict]) -> dict:
    """What the AI is allowed to know: rounded numbers in human units."""
    ind = report.get("indicators", {})
    dp = 2 if report["entry"] >= 10 else 4 if report["entry"] >= 0.1 else 6

    def pct(key):
        v = ind.get(key)
        return None if v is None else round(v * 100, 2)

    return {
        "coin": report["symbol"].removesuffix("USDT"),
        "candle_size": report.get("interval", "1h"),
        "call": report["call"],
        "call_meaning": {"PUMP": "likely to go up", "DUMP": "likely to go down",
                         "SKIP": "not sure, no trade"}[report["call"]],
        # For SKIP there is no "called side", so give both chances instead of a confidence
        "confidence_pct": None if report["call"] == "SKIP" or report.get("confidence") is None
        else round(report["confidence"] * 100),
        "chance_up_pct": None if report.get("p_up") is None else round(report["p_up"] * 100),
        "chance_down_pct": None if report.get("p_down") is None else round(report["p_down"] * 100),
        "call_rule": "PUMP needs chance up of 55% or more and 15 points above chance down; "
                     "DUMP is the same the other way; otherwise SKIP",
        "price": round(report["entry"], dp),
        "stop_loss": None if report.get("stop_loss") is None else round(report["stop_loss"], dp),
        "take_profits": [{"tp": t["n"], "price": round(t["price"], dp),
                          "hit_rate_pct": None if t.get("hit_rate") is None else round(t["hit_rate"] * 100)}
                         for t in report.get("tps", [])],
        "supports": [round(x["price"], dp) for x in report.get("levels", {}).get("supports", [])],
        "resistances": [round(x["price"], dp) for x in report.get("levels", {}).get("resistances", [])],
        "rsi_14": _r(ind.get("rsi_14"), 1),
        "atr_pct": pct("atr_pct"),
        "change_24h_pct": pct("ret_24h"),
        "change_72h_pct": pct("ret_72h"),
        "btc_change_24h_pct": pct("btc_ret_24h"),
        "price_vs_ema200": None if ind.get("dist_ema200") is None else
        ("above" if ind["dist_ema200"] > 0 else "below"),
        "tags": report.get("tags", {}),
        "low_liquidity": report.get("low_liquidity", False),
        "cooling_down": report.get("paused", False),
        # Set when big bad news turned a PUMP into SKIP (safety rule, not the AI's choice)
        "news_brake": None if not report.get("news_brake") else {
            "headline": report["news_brake"]["title"],
            "meaning": "The chart alone pointed up, but this big bad headline about the coin "
                       "made Kairos wait (a safety rule)."},
        "headlines": [{"id": n["id"], "title": n["title"], "source": n["source"],
                       "published_at": n["published_at"][:16].replace("T", " ") + " UTC"}
                      for n in news],
    }


def explain_report(report: dict, news: list[dict]) -> AIOutput | None:
    """AI text for one report, or None if the AI is unavailable or misbehaves."""
    payload = build_payload(report, news)
    user = (
        "Data (JSON):\n" + json.dumps(payload) + "\n\n"
        "Return JSON with exactly these keys:\n"
        '{"chart_explanation": "what the chart and the call mean, max 3 sentences",\n'
        ' "news_summary": "what the headlines say about this coin, max 3 sentences (say if there is no news)",\n'
        ' "news": [{"id": "n1", "sentiment": -1.0 to 1.0, "importance": 1 to 5, '
        '"type": "listing|hack|regulation|partnership|macro|other"}],\n'
        ' "risk_notes": ["short risk reminders, max 3"]}\n'
        "Give one news entry per headline id."
    )
    try:
        raw = _RawOutput.model_validate(parse_json(chat(
            [{"role": "system", "content": SYSTEM_PROMPT}, {"role": "user", "content": user}],
            schema=REPORT_SCHEMA)))
    except (ValidationError, Exception) as e:  # bad JSON, rate limit, network: fall back
        _fail(e)
        return None
    tags = []
    ids = {n["id"] for n in news}
    for item in raw.news:
        try:
            tag = NewsTag.model_validate(item)
        except ValidationError:
            continue  # e.g. sentiment "neutral" instead of a number: drop just this tag
        if tag.id in ids:
            tags.append(tag)
    allowed = allowed_numbers(payload)
    return AIOutput(
        chart_explanation=guard_text(raw.chart_explanation, allowed),
        news_summary=guard_text(raw.news_summary, allowed),
        news=tags,
        risk_notes=[t for t in (guard_text(x, allowed) for x in raw.risk_notes[:3]) if t],
    )


def explain_hot(coins: list[dict]) -> dict[str, str] | None:
    """One short line per hot coin: why it is in the news, from its headlines only.
    One request for the whole list. Returns {coin: line}, or None if the AI fails."""
    payload = [{"coin": c["coin"], "change_24h_pct": c["change_24h_pct"],
                "traded_vs_usual_day": c["volume_ratio"], "headlines": c["headlines"]} for c in coins]
    user = ("Coins that are in the news today (JSON):\n" + json.dumps(payload) + "\n\n"
            "For each coin, write ONE short sentence (max 25 words) saying why it is in the news, "
            "using only its headlines. Plain words for a beginner. No advice, no predictions. "
            'Reply as JSON: {"coins": [{"coin": "PEPE", "why": "..."}]}')
    try:
        raw = parse_json(chat([{"role": "system", "content": SYSTEM_PROMPT}, {"role": "user", "content": user}],
                              schema=HOT_SCHEMA, max_tokens=700))
    except Exception as e:
        _fail(e)
        return None
    allowed = allowed_numbers(payload)
    known = {c["coin"] for c in coins}
    out = {}
    for item in raw.get("coins", []):
        coin, why = str(item.get("coin", "")).upper(), guard_text(str(item.get("why", "")), allowed)
        if coin in known and why:
            out[coin] = why
    return out


RATE_SCHEMA = {
    "type": "object",
    "properties": {"news": REPORT_SCHEMA["properties"]["news"]},
    "required": ["news"],
}


def rate_headlines(items: list[dict]) -> dict[str, dict] | None:
    """Score headlines for the coin each one is about: how good or bad, and how big.
    items: [{id, coin, title, source}]. One request for all of them. Code decides
    what to do with the scores. Returns {id: {sentiment, importance, type}}, or None
    if the AI fails (then nothing is saved and the next hour tries again)."""
    if not items:
        return {}
    user = ("Headlines about coins (JSON):\n" + json.dumps(items) + "\n\n"
            "Rate each headline for ITS coin only: sentiment from -1.0 (very bad for the price) to 1.0 "
            "(very good), importance from 1 (minor) to 5 (huge, like a hack, a ban, a delisting or a big "
            "exchange listing), and its type. Most headlines are minor: use 4 or 5 only for real events. "
            'Reply as JSON: {"news": [{"id": "w1", "sentiment": -0.2, "importance": 2, "type": "other"}]}')
    try:
        raw = parse_json(chat([{"role": "system", "content": SYSTEM_PROMPT}, {"role": "user", "content": user}],
                              schema=RATE_SCHEMA, max_tokens=60 + 40 * len(items)))
    except Exception as e:
        _fail(e)
        return None
    known = {it["id"] for it in items}
    out: dict[str, dict] = {}
    for tag in raw.get("news", []):
        try:
            t = NewsTag(**tag)   # one bad tag is dropped, the rest are kept
        except Exception:
            continue
        if t.id in known:
            out[t.id] = {"sentiment": t.sentiment, "importance": t.importance, "type": t.type}
    return out


def explain_trade(info: dict) -> str | None:
    """2 to 3 lines on why a closed trade likely won or lost, from tags and headlines only."""
    user = ("Closed paper trade (JSON):\n" + json.dumps(info) + "\n\n"
            "In 2 to 3 short sentences, explain the LIKELY causes of this result using only the "
            "cause tags and headlines given. Say 'likely'. Reply as JSON: {\"why\": \"...\"}")
    try:
        raw = chat([{"role": "system", "content": SYSTEM_PROMPT}, {"role": "user", "content": user}],
                   schema=WHY_SCHEMA, max_tokens=400)
        text = str(parse_json(raw).get("why", ""))
    except Exception as e:
        _fail(e)
        return None
    return guard_text(text, allowed_numbers(info)) or None


def monthly_summary(info: dict) -> str | None:
    """Patterns of last month and suggested rule changes (applied only after approval)."""
    user = ("Monthly paper trading results and patterns (JSON):\n" + json.dumps(info) + "\n\n"
            "List the 3 clearest patterns, then suggest up to 2 rule changes to TEST in a backtest. "
            "Say these are suggestions, not proven. Max 8 sentences. Reply as JSON: {\"summary\": \"...\"}")
    try:
        raw = chat([{"role": "system", "content": SYSTEM_PROMPT}, {"role": "user", "content": user}],
                   schema=SUMMARY_SCHEMA, max_tokens=800)
        text = str(parse_json(raw).get("summary", ""))
    except Exception as e:
        _fail(e)
        return None
    return guard_text(text, allowed_numbers(info)) or None
