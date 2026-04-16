from __future__ import annotations

import re
import unicodedata
from datetime import date, datetime
from decimal import Decimal


INVISIBLE_RE = re.compile(r"[\u200b-\u200f\uFEFF]")
WHITESPACE_RE = re.compile(r"\s+")


def normalize_text(value: object) -> str:
    if value is None:
        return ""
    text = str(value)
    text = unicodedata.normalize("NFKC", text)
    text = INVISIBLE_RE.sub("", text)
    text = text.replace("\r\n", "\n").replace("\r", "\n")
    text = WHITESPACE_RE.sub(" ", text).strip()
    return text


def normalize_datetime_value(value: object) -> str:
    if value in (None, ""):
        return ""
    if isinstance(value, datetime):
        return value.strftime("%Y-%m-%d %H:%M:%S")
    if isinstance(value, date):
        return datetime.combine(value, datetime.min.time()).strftime("%Y-%m-%d %H:%M:%S")
    if isinstance(value, Decimal):
        value = float(value)
    return normalize_text(value)


def build_exact_fingerprint(data: dict) -> str:
    parts = [
        normalize_text(data.get("recommender_name")),
        normalize_text(data.get("recommender_org_title")),
        normalize_text(data.get("reserve_category")),
        normalize_text(data.get("candidate_name")),
        normalize_text(data.get("candidate_org_title")),
    ]
    return "|".join(parts)


def build_suspected_fingerprint(data: dict) -> str:
    parts = [
        normalize_text(data.get("candidate_name")),
        normalize_text(data.get("candidate_org_title")),
        normalize_text(data.get("reserve_category")),
    ]
    return "|".join(parts)
