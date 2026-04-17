from __future__ import annotations

from datetime import datetime
from typing import Literal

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


class RecommenderBrief(BaseModel):
    name: str
    org_title: str


class SummarySourceRecord(BaseModel):
    id: int
    batch_id: int
    batch_file_name: str | None = None
    row_number: int
    recommender_name: str
    recommender_org_title: str
    candidate_org_title: str
    recorder_name: str | None = None
    recorded_at: str | None = None
    remark: str | None = None


class SameNameRelatedSummary(BaseModel):
    summary_index: int
    candidate_org_title: str
    recommender_count: int
    file_names: list[str]
    is_current: bool = False


class QualitativeDetailItem(BaseModel):
    recommender_name: str
    recommender_org_title: str
    text: str


class QualitativeSummary(BaseModel):
    filled_count: int
    items: list[QualitativeDetailItem]


class QuantitativeDetailItem(BaseModel):
    recommender_name: str
    recommender_org_title: str
    score: float


class QuantitativeSummary(BaseModel):
    average: float | None = None
    score_count: int
    items: list[QuantitativeDetailItem]


class AbilitySummary(BaseModel):
    qualitative: QualitativeSummary
    quantitative: QuantitativeSummary


class CandidateSummary(BaseModel):
    summary_index: int
    candidate_name: str
    candidate_org_title: str
    reserve_categories: list[str]
    recommender_count: int
    recommenders: list[RecommenderBrief]
    recorder_names: list[str]
    recorded_at_values: list[str]
    remarks: list[str]
    source_records: list[SummarySourceRecord]
    prof: AbilitySummary
    comp: AbilitySummary
    innov: AbilitySummary
    manage: AbilitySummary
    title: AbilitySummary
    exp: AbilitySummary
    same_name_conflict: bool
    same_name_confirmed: bool = False
    same_name_org_titles: list[str]
    same_name_related_summaries: list[SameNameRelatedSummary] = []
    latest_record_id: int
    latest_created_at: datetime


class CandidateSummaryListResponse(BaseModel):
    items: list[CandidateSummary]
    total: int


class QuantitativeOverviewItem(BaseModel):
    key: str
    label: str
    average: float | None = None
    score_count: int


class CandidateSummaryStatsResponse(BaseModel):
    unique_candidates: int
    unique_recommenders: int
    quantitative_overview: list[QuantitativeOverviewItem] = []
    metric_3: int = 0
    metric_4: int = 0


class OverviewCardMetric(BaseModel):
    key: str
    label: str
    value: float
    suffix: str | None = None
    description: str | None = None


class AbilityLevelDistributionItem(BaseModel):
    level_key: Literal["excellent", "good", "average"]
    label: str
    count: int


class AbilityReportItem(BaseModel):
    key: str
    label: str
    average: float | None = None
    score_count: int
    levels: list[AbilityLevelDistributionItem]


class CandidateRankingItem(BaseModel):
    rank: int
    candidate_name: str
    candidate_org_title: str
    reserve_categories: list[str]
    recommender_count: int
    overall_average: float | None = None
    same_name_status: Literal["normal", "pending", "confirmed"]
    latest_created_at: datetime


class RecommenderRankingItem(BaseModel):
    rank: int
    recommender_name: str
    recommender_org_title: str
    record_count: int
    candidate_count: int
    overall_average: float | None = None


class ProblemCandidateItem(BaseModel):
    rank: int
    candidate_name: str
    candidate_org_title: str
    issue_count: int
    same_name_status: Literal["normal", "pending", "confirmed"]
    missing_qualitative_count: int
    missing_quantitative_count: int


class DataQualitySummary(BaseModel):
    pending_same_name_count: int
    confirmed_same_name_count: int
    missing_qualitative_count: int
    missing_quantitative_count: int
    problem_candidates: list[ProblemCandidateItem] = []


class ReportOverviewResponse(BaseModel):
    reserve_category_options: list[str] = []
    overview_cards: list[OverviewCardMetric]
    ability_overview: list[AbilityReportItem]
    candidate_ranking: list[CandidateRankingItem]
    recommender_ranking: list[RecommenderRankingItem]
    data_quality: DataQualitySummary


class CandidateAiAbilitySummary(BaseModel):
    has_enough_text: bool
    strengths: str
    risks: str
    conclusion: str


class CandidateAiOverallSummary(BaseModel):
    has_enough_text: bool
    strengths: str
    risks: str
    recommendation: str


class CandidateAiSummaryPayload(BaseModel):
    prof: CandidateAiAbilitySummary
    comp: CandidateAiAbilitySummary
    innov: CandidateAiAbilitySummary
    manage: CandidateAiAbilitySummary
    title: CandidateAiAbilitySummary
    exp: CandidateAiAbilitySummary
    overall: CandidateAiOverallSummary


class CandidateAiSummaryResponse(BaseModel):
    status: Literal["not_generated", "stale", "ready", "error"]
    enabled: bool
    candidate_name: str
    candidate_org_title: str
    latest_record_id: int
    is_stale: bool = False
    generated_at: datetime | None = None
    model_name: str | None = None
    error_message: str | None = None
    summary: CandidateAiSummaryPayload | None = None


class UpdateCandidateOrgTitleRequest(BaseModel):
    record_ids: list[int]
    candidate_name: str
    current_candidate_org_title: str
    next_candidate_org_title: str


class ConfirmSameNameRequest(BaseModel):
    candidate_name: str
    org_titles: list[str]


class MutationResultResponse(BaseModel):
    message: str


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
