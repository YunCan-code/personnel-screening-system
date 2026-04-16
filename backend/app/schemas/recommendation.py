from __future__ import annotations

from datetime import datetime

from pydantic import BaseModel, ConfigDict


class RecommendationSummary(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    batch_id: int
    row_number: int
    sequence_number: str | None
    recommender_name: str
    recommender_org_title: str
    reserve_category: str
    candidate_name: str
    candidate_org_title: str
    prof_qual: str | None = None
    prof_quant: str | None = None
    comp_qual: str | None = None
    comp_quant: str | None = None
    innov_qual: str | None = None
    innov_quant: str | None = None
    manage_qual: str | None = None
    manage_quant: str | None = None
    title_qual: str | None = None
    title_quant: str | None = None
    exp_qual: str | None = None
    exp_quant: str | None = None
    recorder_name: str | None
    recorded_at: str | None
    remark: str | None
    has_suspected_duplicate: bool
    created_at: datetime


class RecommendationListResponse(BaseModel):
    items: list[RecommendationSummary]
    total: int


class RecommendationStatsResponse(BaseModel):
    unique_candidates: int
    unique_recommenders: int
    metric_3: int = 0
    metric_4: int = 0


class SnapshotDetail(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    row_number: int
    status: str
    raw_data: dict
    normalized_data: dict | None
    failure_reason: str | None
    exact_duplicate_record_id: int | None
    suspected_match_ids: list[int] | None
    created_at: datetime


class BatchBrief(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    file_name: str
    file_hash: str
    template_version: str
    status: str
    uploaded_at: datetime


class RecommendationDetail(RecommendationSummary):
    batch: BatchBrief
    snapshot: SnapshotDetail | None
