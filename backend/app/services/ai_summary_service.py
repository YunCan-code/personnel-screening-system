from __future__ import annotations

import hashlib
import json
from datetime import datetime

import httpx
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models import CandidateAiSummary
from app.schemas.recommendation import (
    CandidateAiAbilitySummary,
    CandidateAiOverallSummary,
    CandidateAiSummaryPayload,
    CandidateAiSummaryResponse,
)
from app.services.import_service import get_candidate_summary_by_record_id

ABILITY_LABELS = {
    "prof": "职业素养",
    "comp": "专业能力",
    "innov": "创新能力",
    "manage": "管理能力",
    "title": "职称技能",
    "exp": "岗位经历",
}

NO_TEXT_MESSAGE = "暂无足够文本，不生成总结"


def _is_ai_available() -> bool:
    return bool(
        settings.ai_enabled
        and settings.ai_api_key
        and settings.ai_base_url
        and settings.ai_model
    )


def _build_empty_ability_summary() -> CandidateAiAbilitySummary:
    return CandidateAiAbilitySummary(
        has_enough_text=False,
        strengths=NO_TEXT_MESSAGE,
        risks=NO_TEXT_MESSAGE,
        conclusion=NO_TEXT_MESSAGE,
    )


def _build_empty_overall_summary() -> CandidateAiOverallSummary:
    return CandidateAiOverallSummary(
        has_enough_text=False,
        strengths=NO_TEXT_MESSAGE,
        risks=NO_TEXT_MESSAGE,
        recommendation=NO_TEXT_MESSAGE,
    )


def _build_default_payload() -> CandidateAiSummaryPayload:
    return CandidateAiSummaryPayload(
        prof=_build_empty_ability_summary(),
        comp=_build_empty_ability_summary(),
        innov=_build_empty_ability_summary(),
        manage=_build_empty_ability_summary(),
        title=_build_empty_ability_summary(),
        exp=_build_empty_ability_summary(),
        overall=_build_empty_overall_summary(),
    )


def _normalize_string(value: object, fallback: str) -> str:
    if isinstance(value, str):
        text = value.strip()
        if text:
            return text
    return fallback


def _normalize_provider_payload(payload: dict, allowed_dimension_keys: set[str]) -> CandidateAiSummaryPayload:
    default_payload = _build_default_payload().model_dump()

    for ability_key in ABILITY_LABELS:
        if ability_key not in allowed_dimension_keys:
            continue
        ability_payload = payload.get(ability_key) if isinstance(payload, dict) else None
        if not isinstance(ability_payload, dict):
            continue
        default_payload[ability_key] = {
            "has_enough_text": True,
            "strengths": _normalize_string(ability_payload.get("strengths"), NO_TEXT_MESSAGE),
            "risks": _normalize_string(ability_payload.get("risks"), NO_TEXT_MESSAGE),
            "conclusion": _normalize_string(ability_payload.get("conclusion"), NO_TEXT_MESSAGE),
        }

    overall_payload = payload.get("overall") if isinstance(payload, dict) else None
    if isinstance(overall_payload, dict) and allowed_dimension_keys:
        default_payload["overall"] = {
            "has_enough_text": True,
            "strengths": _normalize_string(overall_payload.get("strengths"), NO_TEXT_MESSAGE),
            "risks": _normalize_string(overall_payload.get("risks"), NO_TEXT_MESSAGE),
            "recommendation": _normalize_string(overall_payload.get("recommendation"), NO_TEXT_MESSAGE),
        }

    return CandidateAiSummaryPayload.model_validate(default_payload)


def _extract_prompt_source(summary: dict) -> tuple[dict, set[str]]:
    prompt_dimensions: dict[str, dict] = {}
    allowed_dimension_keys: set[str] = set()

    for ability_key, label in ABILITY_LABELS.items():
        ability = summary[ability_key]
        qualitative_items = [
            {
                "recommender_name": item["recommender_name"],
                "recommender_org_title": item["recommender_org_title"],
                "text": item["text"],
            }
            for item in ability["qualitative"]["items"]
            if item.get("text")
        ]
        if not qualitative_items:
            continue

        allowed_dimension_keys.add(ability_key)
        prompt_dimensions[ability_key] = {
            "label": label,
            "qualitative_items": qualitative_items,
            "quantitative_average": ability["quantitative"]["average"],
            "quantitative_score_count": ability["quantitative"]["score_count"],
            "recommender_count": summary["recommender_count"],
        }

    return prompt_dimensions, allowed_dimension_keys


def _build_source_fingerprint(summary: dict) -> str:
    payload = {
        "candidate_name": summary["candidate_name"],
        "candidate_org_title": summary["candidate_org_title"],
        "reserve_categories": summary["reserve_categories"],
        "recommenders": summary["recommenders"],
        "abilities": {
            ability_key: {
                "qualitative": summary[ability_key]["qualitative"]["items"],
                "quantitative": summary[ability_key]["quantitative"]["items"],
                "average": summary[ability_key]["quantitative"]["average"],
                "score_count": summary[ability_key]["quantitative"]["score_count"],
            }
            for ability_key in ABILITY_LABELS
        },
    }
    serialized = json.dumps(payload, ensure_ascii=False, sort_keys=True, separators=(",", ":"))
    return hashlib.sha256(serialized.encode("utf-8")).hexdigest()


def _extract_content_text(content: object) -> str:
    if isinstance(content, str):
        return content
    if isinstance(content, list):
        parts: list[str] = []
        for item in content:
            if isinstance(item, dict):
                text = item.get("text")
                if isinstance(text, str):
                    parts.append(text)
        return "\n".join(parts)
    raise ValueError("AI 服务返回内容为空")


def _call_ai_provider(summary: dict) -> CandidateAiSummaryPayload:
    prompt_dimensions, allowed_dimension_keys = _extract_prompt_source(summary)
    if not allowed_dimension_keys:
        return _build_default_payload()

    request_payload = {
        "candidate_name": summary["candidate_name"],
        "candidate_org_title": summary["candidate_org_title"],
        "reserve_categories": summary["reserve_categories"],
        "recommender_count": summary["recommender_count"],
        "dimensions": prompt_dimensions,
    }

    system_prompt = (
        "你是一名谨慎的人才评价辅助助手。"
        "请只基于输入文本做概括，不要编造事实，不要输出过强结论。"
        "要把原文事实和综合判断区分开，语言保持保守、简洁、可读。"
        "请仅返回 JSON，不要输出 Markdown，不要补充解释。"
    )
    user_prompt = (
        "请根据以下候选人的推荐定性文本，输出结构化总结。"
        "只需要为提供了文本的能力维度生成内容；没有出现在输入中的维度不要自行补充。"
        "每个能力维度必须输出 strengths、risks、conclusion 三个字段；overall 必须输出 strengths、risks、recommendation。"
        "如果证据不足，请明确写出“信息有限”或“仍需结合原文判断”。\n"
        f"{json.dumps(request_payload, ensure_ascii=False, indent=2)}"
    )

    with httpx.Client(timeout=settings.ai_timeout_seconds) as client:
        response = client.post(
            f"{settings.ai_base_url.rstrip('/')}/chat/completions",
            headers={
                "Authorization": f"Bearer {settings.ai_api_key}",
                "Content-Type": "application/json",
            },
            json={
                "model": settings.ai_model,
                "temperature": 0.2,
                "response_format": {"type": "json_object"},
                "messages": [
                    {"role": "system", "content": system_prompt},
                    {"role": "user", "content": user_prompt},
                ],
            },
        )
        response.raise_for_status()
        data = response.json()

    try:
        raw_content = data["choices"][0]["message"]["content"]
    except (KeyError, IndexError, TypeError) as exc:
        raise ValueError("AI 服务返回格式不符合预期") from exc

    content_text = _extract_content_text(raw_content).strip()
    if content_text.startswith("```"):
        content_text = content_text.strip("`")
        if content_text.lower().startswith("json"):
            content_text = content_text[4:].strip()
    parsed = json.loads(content_text)
    return _normalize_provider_payload(parsed, allowed_dimension_keys)


def _build_response(
    *,
    summary: dict,
    status: str,
    enabled: bool,
    cached: CandidateAiSummary | None = None,
    is_stale: bool = False,
    payload: CandidateAiSummaryPayload | None = None,
    error_message: str | None = None,
) -> CandidateAiSummaryResponse:
    return CandidateAiSummaryResponse(
        status=status,
        enabled=enabled,
        candidate_name=summary["candidate_name"],
        candidate_org_title=summary["candidate_org_title"],
        latest_record_id=summary["latest_record_id"],
        is_stale=is_stale,
        generated_at=cached.generated_at if cached else None,
        model_name=cached.model_name if cached else settings.ai_model,
        error_message=error_message if error_message is not None else (cached.error_message if cached else None),
        summary=payload,
    )


def get_candidate_ai_summary(db: Session, record_id: int) -> CandidateAiSummaryResponse:
    summary = get_candidate_summary_by_record_id(db, record_id)
    if not summary:
        raise LookupError("未找到对应的被推荐人汇总信息")

    enabled = _is_ai_available()
    fingerprint = _build_source_fingerprint(summary)
    cached = db.scalar(
        select(CandidateAiSummary).where(
            CandidateAiSummary.candidate_name == summary["candidate_name"],
            CandidateAiSummary.candidate_org_title == summary["candidate_org_title"],
        )
    )
    if not cached:
        return _build_response(summary=summary, status="not_generated", enabled=enabled)

    if cached.source_fingerprint != fingerprint:
        return _build_response(summary=summary, status="stale", enabled=enabled, cached=cached, is_stale=True)

    if cached.status == "ready" and cached.summary_payload:
        payload = CandidateAiSummaryPayload.model_validate(cached.summary_payload)
        return _build_response(summary=summary, status="ready", enabled=enabled, cached=cached, payload=payload)

    if cached.status == "error":
        return _build_response(summary=summary, status="error", enabled=enabled, cached=cached)

    return _build_response(summary=summary, status="not_generated", enabled=enabled, cached=cached)


def generate_candidate_ai_summary(db: Session, record_id: int, *, force: bool = False) -> CandidateAiSummaryResponse:
    summary = get_candidate_summary_by_record_id(db, record_id)
    if not summary:
        raise LookupError("未找到对应的被推荐人汇总信息")
    if not _is_ai_available():
        raise ValueError("AI 总结未启用，请先配置 AI_ENABLED、AI_API_KEY、AI_BASE_URL 和 AI_MODEL")

    fingerprint = _build_source_fingerprint(summary)
    cached = db.scalar(
        select(CandidateAiSummary).where(
            CandidateAiSummary.candidate_name == summary["candidate_name"],
            CandidateAiSummary.candidate_org_title == summary["candidate_org_title"],
        )
    )
    if (
        cached
        and not force
        and cached.source_fingerprint == fingerprint
        and cached.status == "ready"
        and cached.summary_payload
    ):
        payload = CandidateAiSummaryPayload.model_validate(cached.summary_payload)
        return _build_response(summary=summary, status="ready", enabled=True, cached=cached, payload=payload)

    cache_row = cached or CandidateAiSummary(
        candidate_name=summary["candidate_name"],
        candidate_org_title=summary["candidate_org_title"],
        source_fingerprint=fingerprint,
    )

    try:
        payload = _call_ai_provider(summary)
        cache_row.latest_record_id = summary["latest_record_id"]
        cache_row.source_fingerprint = fingerprint
        cache_row.status = "ready"
        cache_row.summary_payload = payload.model_dump()
        cache_row.generated_at = datetime.utcnow()
        cache_row.model_name = settings.ai_model
        cache_row.error_message = None
        db.add(cache_row)
        db.commit()
        db.refresh(cache_row)
        return _build_response(summary=summary, status="ready", enabled=True, cached=cache_row, payload=payload)
    except Exception as exc:
        cache_row.latest_record_id = summary["latest_record_id"]
        cache_row.source_fingerprint = fingerprint
        cache_row.status = "error"
        cache_row.summary_payload = None
        cache_row.generated_at = datetime.utcnow()
        cache_row.model_name = settings.ai_model
        cache_row.error_message = str(exc)
        db.add(cache_row)
        db.commit()
        raise
