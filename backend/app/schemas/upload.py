from __future__ import annotations

from datetime import datetime

from pydantic import BaseModel, ConfigDict

from app.schemas.recommendation import BatchBrief


class UploadBatchSummary(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    file_name: str
    file_hash: str
    file_size: int
    uploader: str | None
    template_version: str
    status: str
    duplicate_of_batch_id: int | None
    total_rows: int
    inserted_rows: int
    exact_duplicate_rows: int
    suspected_duplicate_rows: int
    failed_rows: int
    error_message: str | None
    uploaded_at: datetime
    completed_at: datetime | None


class UploadResponse(BaseModel):
    batch_id: int
    status: str
    duplicate_file: bool
    duplicate_of_batch_id: int | None = None
    total_rows: int = 0
    inserted_rows: int = 0
    exact_duplicate_rows: int = 0
    suspected_duplicate_rows: int = 0
    failed_rows: int = 0
    message: str


class UploadStatsResponse(BaseModel):
    total_uploaded_files: int
    today_uploaded_files: int


class UploadBatchListResponse(BaseModel):
    items: list[UploadBatchSummary]
    total: int


class UploadSnapshotItem(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    row_number: int
    status: str
    failure_reason: str | None
    exact_duplicate_record_id: int | None
    suspected_match_ids: list[int] | None
    raw_data: dict
    normalized_data: dict | None


class UploadBatchDetail(UploadBatchSummary):
    duplicate_of: BatchBrief | None = None
    snapshots: list[UploadSnapshotItem]
