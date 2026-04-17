from __future__ import annotations

import httpx

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session

from app.core.config import settings
from app.db.session import get_db
from app.schemas.recommendation import (
    CandidateAiSummaryResponse,
    CandidateSummary,
    CandidateSummaryListResponse,
    CandidateSummaryStatsResponse,
    ConfirmSameNameRequest,
    MutationResultResponse,
    ReportOverviewResponse,
    RecommendationDetail,
    RecommendationListResponse,
    RecommendationStatsResponse,
    UpdateCandidateOrgTitleRequest,
)
from app.services.ai_summary_service import generate_candidate_ai_summary, get_candidate_ai_summary
from app.services.export_service import build_candidate_summary_export_workbook, build_export_workbook
from app.services.import_service import (
    confirm_candidate_same_name,
    get_candidate_summary_stats,
    get_reports_overview,
    get_recommendation_detail,
    get_recommendation_stats,
    list_candidate_summaries,
    list_candidate_summaries_for_export,
    list_recommendations,
    list_recommendations_for_export,
    update_candidate_org_title_for_summary,
)

router = APIRouter(prefix="/recommendations", tags=["recommendations"])


@router.get("", response_model=RecommendationListResponse)
def get_recommendations(
    candidate_name: str | None = Query(default=None),
    recommender_name: str | None = Query(default=None),
    reserve_category: str | None = Query(default=None),
    recorded_from: str | None = Query(default=None),
    recorded_to: str | None = Query(default=None),
    skip: int = Query(default=0, ge=0),
    limit: int = Query(default=20, ge=1, le=200),
    db: Session = Depends(get_db),
) -> RecommendationListResponse:
    items, total = list_recommendations(
        db,
        candidate_name=candidate_name,
        recommender_name=recommender_name,
        reserve_category=reserve_category,
        recorded_from=recorded_from,
        recorded_to=recorded_to,
        skip=skip,
        limit=limit,
    )
    return RecommendationListResponse(items=items, total=total)


@router.get("/stats", response_model=RecommendationStatsResponse)
def get_stats(db: Session = Depends(get_db)) -> RecommendationStatsResponse:
    stats = get_recommendation_stats(db)
    return RecommendationStatsResponse(**stats)


@router.get("/candidate-summaries", response_model=CandidateSummaryListResponse)
def get_candidate_summaries(
    candidate_name: str | None = Query(default=None),
    recommender_name: str | None = Query(default=None),
    skip: int = Query(default=0, ge=0),
    limit: int = Query(default=20, ge=1, le=200),
    db: Session = Depends(get_db),
) -> CandidateSummaryListResponse:
    items, total = list_candidate_summaries(
        db,
        candidate_name=candidate_name,
        recommender_name=recommender_name,
        skip=skip,
        limit=limit,
    )
    return CandidateSummaryListResponse(items=items, total=total)


@router.get("/candidate-summaries/stats", response_model=CandidateSummaryStatsResponse)
def get_candidate_summaries_stats(db: Session = Depends(get_db)) -> CandidateSummaryStatsResponse:
    stats = get_candidate_summary_stats(db)
    return CandidateSummaryStatsResponse(**stats)


@router.get("/reports/overview", response_model=ReportOverviewResponse)
def get_reports_overview_data(
    reserve_category: str | None = Query(default=None),
    db: Session = Depends(get_db),
) -> ReportOverviewResponse:
    report = get_reports_overview(db, reserve_category=reserve_category)
    return ReportOverviewResponse(**report)


@router.get("/candidate-summaries/export")
def export_candidate_summaries(
    candidate_name: str | None = Query(default=None),
    recommender_name: str | None = Query(default=None),
    db: Session = Depends(get_db),
):
    items = list_candidate_summaries_for_export(
        db,
        candidate_name=candidate_name,
        recommender_name=recommender_name,
    )
    content = build_candidate_summary_export_workbook([CandidateSummary.model_validate(item) for item in items])
    headers = {"Content-Disposition": 'attachment; filename="candidate_summaries_export.xlsx"'}
    return StreamingResponse(
        iter([content]),
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers=headers,
    )


@router.patch("/candidate-summaries/org-title", response_model=MutationResultResponse)
def update_candidate_summary_org_title(
    payload: UpdateCandidateOrgTitleRequest,
    db: Session = Depends(get_db),
) -> MutationResultResponse:
    try:
        updated_count = update_candidate_org_title_for_summary(
            db,
            record_ids=payload.record_ids,
            candidate_name=payload.candidate_name,
            current_candidate_org_title=payload.current_candidate_org_title,
            next_candidate_org_title=payload.next_candidate_org_title,
        )
    except LookupError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    return MutationResultResponse(message=f"已修正 {updated_count} 条推荐记录的被推荐人单位与职务")


@router.post("/candidate-summaries/confirm-same-name", response_model=MutationResultResponse)
def confirm_candidate_summary_same_name(
    payload: ConfirmSameNameRequest,
    db: Session = Depends(get_db),
) -> MutationResultResponse:
    try:
        confirm_candidate_same_name(
            db,
            candidate_name=payload.candidate_name,
            org_titles=payload.org_titles,
        )
    except LookupError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    return MutationResultResponse(message="已确认该姓名对应多位不同人员")


@router.get("/candidate-summaries/{record_id}/ai-summary", response_model=CandidateAiSummaryResponse)
def get_candidate_summary_ai_summary(
    record_id: int,
    db: Session = Depends(get_db),
) -> CandidateAiSummaryResponse:
    try:
        return get_candidate_ai_summary(db, record_id)
    except LookupError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@router.post("/candidate-summaries/{record_id}/ai-summary", response_model=CandidateAiSummaryResponse)
def create_candidate_summary_ai_summary(
    record_id: int,
    db: Session = Depends(get_db),
) -> CandidateAiSummaryResponse:
    try:
        return generate_candidate_ai_summary(db, record_id)
    except LookupError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except httpx.HTTPStatusError as exc:
        raise HTTPException(status_code=502, detail=f"AI 服务调用失败：{exc.response.status_code}") from exc
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"生成 AI 总结失败：{exc}") from exc


@router.post("/candidate-summaries/{record_id}/ai-summary/regenerate", response_model=CandidateAiSummaryResponse)
def regenerate_candidate_summary_ai_summary(
    record_id: int,
    db: Session = Depends(get_db),
) -> CandidateAiSummaryResponse:
    try:
        return generate_candidate_ai_summary(db, record_id, force=True)
    except LookupError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except httpx.HTTPStatusError as exc:
        raise HTTPException(status_code=502, detail=f"AI 服务调用失败：{exc.response.status_code}") from exc
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"重新生成 AI 总结失败：{exc}") from exc


@router.get("/export")
def export_recommendations(
    candidate_name: str | None = Query(default=None),
    recommender_name: str | None = Query(default=None),
    reserve_category: str | None = Query(default=None),
    recorded_from: str | None = Query(default=None),
    recorded_to: str | None = Query(default=None),
    db: Session = Depends(get_db),
):
    records = list_recommendations_for_export(
        db,
        candidate_name=candidate_name,
        recommender_name=recommender_name,
        reserve_category=reserve_category,
        recorded_from=recorded_from,
        recorded_to=recorded_to,
    )
    content = build_export_workbook(records)
    headers = {"Content-Disposition": f'attachment; filename="{settings.export_filename}"'}
    return StreamingResponse(
        iter([content]),
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers=headers,
    )


@router.get("/{record_id}", response_model=RecommendationDetail)
def get_recommendation(record_id: int, db: Session = Depends(get_db)) -> RecommendationDetail:
    record = get_recommendation_detail(db, record_id)
    if not record:
        raise HTTPException(status_code=404, detail="记录不存在")
    return RecommendationDetail.model_validate(record)
