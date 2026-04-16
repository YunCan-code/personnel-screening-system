from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session

from app.core.config import settings
from app.db.session import get_db
from app.schemas.recommendation import RecommendationDetail, RecommendationListResponse, RecommendationStatsResponse
from app.services.export_service import build_export_workbook
from app.services.import_service import (
    get_recommendation_detail,
    get_recommendation_stats,
    list_recommendations,
    list_recommendations_for_export,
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


@router.get("/{record_id}", response_model=RecommendationDetail)
def get_recommendation(record_id: int, db: Session = Depends(get_db)) -> RecommendationDetail:
    record = get_recommendation_detail(db, record_id)
    if not record:
        raise HTTPException(status_code=404, detail="记录不存在")
    return RecommendationDetail.model_validate(record)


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
