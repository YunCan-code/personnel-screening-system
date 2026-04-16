from __future__ import annotations

import hashlib
from datetime import datetime
from zoneinfo import ZoneInfo

from sqlalchemy import Select, func, select
from sqlalchemy.orm import Session, selectinload

from app.core.config import settings
from app.models import BatchStatus, RecordRawSnapshot, RecommendationRecord, SnapshotStatus, UploadBatch
from app.services.excel_parser import ParsedRow, TemplateValidationError, parse_excel
from app.services.normalization import (
    build_exact_fingerprint,
    build_suspected_fingerprint,
    normalize_datetime_value,
    normalize_text,
)

REQUIRED_FIELDS = [
    "recommender_name",
    "recommender_org_title",
    "reserve_category",
    "candidate_name",
    "candidate_org_title",
]


def _build_snapshot(
    *,
    batch_id: int,
    parsed_row: ParsedRow,
    status: SnapshotStatus,
    normalized_data: dict | None,
    failure_reason: str | None = None,
    recommendation_record_id: int | None = None,
    exact_duplicate_record_id: int | None = None,
    suspected_match_ids: list[int] | None = None,
) -> RecordRawSnapshot:
    return RecordRawSnapshot(
        batch_id=batch_id,
        recommendation_record_id=recommendation_record_id,
        row_number=parsed_row.row_number,
        status=status,
        raw_data=parsed_row.raw_data,
        normalized_data=normalized_data,
        failure_reason=failure_reason,
        exact_duplicate_record_id=exact_duplicate_record_id,
        suspected_match_ids=suspected_match_ids,
    )


def _validate_required_fields(normalized_data: dict[str, str]) -> list[str]:
    return [field for field in REQUIRED_FIELDS if not normalized_data.get(field)]


def import_excel_file(db: Session, *, file_name: str, file_bytes: bytes, uploader: str | None = None) -> UploadBatch:
    file_hash = hashlib.sha256(file_bytes).hexdigest()
    file_size = len(file_bytes)

    existing_batch = db.scalar(
        select(UploadBatch)
        .where(
            UploadBatch.file_hash == file_hash,
            UploadBatch.status.in_(
                [BatchStatus.COMPLETED, BatchStatus.COMPLETED_WITH_WARNINGS, BatchStatus.DUPLICATE_FILE]
            ),
        )
        .order_by(UploadBatch.id.asc())
    )
    if existing_batch:
        duplicate_batch = UploadBatch(
            file_name=file_name,
            file_hash=file_hash,
            file_size=file_size,
            uploader=uploader,
            template_version=settings.template_version,
            status=BatchStatus.DUPLICATE_FILE,
            duplicate_of_batch_id=existing_batch.duplicate_of_batch_id or existing_batch.id,
            error_message="文件哈希重复，已拦截重复上传",
            uploaded_at=datetime.utcnow(),
            completed_at=datetime.utcnow(),
        )
        db.add(duplicate_batch)
        db.commit()
        db.refresh(duplicate_batch)
        return duplicate_batch

    batch = UploadBatch(
        file_name=file_name,
        file_hash=file_hash,
        file_size=file_size,
        uploader=uploader,
        template_version=settings.template_version,
        status=BatchStatus.PROCESSING,
    )
    db.add(batch)
    db.commit()
    db.refresh(batch)

    try:
        parsed_rows = parse_excel(file_bytes)
    except (TemplateValidationError, ValueError) as exc:
        batch.status = BatchStatus.FAILED
        batch.error_message = str(exc)
        batch.completed_at = datetime.utcnow()
        db.add(batch)
        db.commit()
        db.refresh(batch)
        return batch

    inserted_count = 0
    exact_duplicate_count = 0
    suspected_duplicate_count = 0
    failed_count = 0

    for parsed_row in parsed_rows:
        normalized_data = dict(parsed_row.normalized_data)
        normalized_data["recorded_at"] = normalize_datetime_value(parsed_row.raw_data.get("recorded_at"))
        missing_fields = _validate_required_fields(normalized_data)

        if missing_fields:
            failed_count += 1
            db.add(
                _build_snapshot(
                    batch_id=batch.id,
                    parsed_row=parsed_row,
                    status=SnapshotStatus.FAILED,
                    normalized_data=normalized_data,
                    failure_reason=f"关键字段缺失: {', '.join(missing_fields)}",
                )
            )
            continue

        exact_fingerprint = build_exact_fingerprint(normalized_data)
        suspected_fingerprint = build_suspected_fingerprint(normalized_data)
        normalized_data["exact_fingerprint"] = exact_fingerprint
        normalized_data["suspected_fingerprint"] = suspected_fingerprint

        exact_match = db.scalar(
            select(RecommendationRecord).where(RecommendationRecord.exact_fingerprint == exact_fingerprint)
        )
        if exact_match:
            exact_duplicate_count += 1
            db.add(
                _build_snapshot(
                    batch_id=batch.id,
                    parsed_row=parsed_row,
                    status=SnapshotStatus.EXACT_DUPLICATE,
                    normalized_data=normalized_data,
                    exact_duplicate_record_id=exact_match.id,
                )
            )
            continue

        suspected_matches = db.scalars(
            select(RecommendationRecord)
            .where(RecommendationRecord.suspected_fingerprint == suspected_fingerprint)
            .order_by(RecommendationRecord.id.asc())
        ).all()
        suspected_ids = [record.id for record in suspected_matches]
        has_suspected_duplicate = bool(suspected_ids)

        record = RecommendationRecord(
            batch_id=batch.id,
            row_number=parsed_row.row_number,
            sequence_number=normalize_text(parsed_row.raw_data.get("sequence_number")) or None,
            recommender_name=normalized_data["recommender_name"],
            recommender_org_title=normalized_data["recommender_org_title"],
            reserve_category=normalized_data["reserve_category"],
            candidate_name=normalized_data["candidate_name"],
            candidate_org_title=normalized_data["candidate_org_title"],
            prof_qual=normalized_data.get("prof_qual"),
            prof_quant=normalized_data.get("prof_quant"),
            comp_qual=normalized_data.get("comp_qual"),
            comp_quant=normalized_data.get("comp_quant"),
            innov_qual=normalized_data.get("innov_qual"),
            innov_quant=normalized_data.get("innov_quant"),
            manage_qual=normalized_data.get("manage_qual"),
            manage_quant=normalized_data.get("manage_quant"),
            title_qual=normalized_data.get("title_qual"),
            title_quant=normalized_data.get("title_quant"),
            exp_qual=normalized_data.get("exp_qual"),
            exp_quant=normalized_data.get("exp_quant"),
            recorder_name=normalized_data.get("recorder_name") or None,
            recorded_at=normalized_data.get("recorded_at") or None,
            remark=normalized_data.get("remark") or None,
            exact_fingerprint=exact_fingerprint,
            suspected_fingerprint=suspected_fingerprint,
            has_suspected_duplicate=has_suspected_duplicate,
        )
        db.add(record)
        db.flush()

        if has_suspected_duplicate:
            suspected_duplicate_count += 1

        db.add(
            _build_snapshot(
                batch_id=batch.id,
                parsed_row=parsed_row,
                status=SnapshotStatus.INSERTED_WITH_WARNING if has_suspected_duplicate else SnapshotStatus.INSERTED,
                normalized_data=normalized_data,
                recommendation_record_id=record.id,
                suspected_match_ids=suspected_ids or None,
            )
        )
        inserted_count += 1

    batch.total_rows = len(parsed_rows)
    batch.inserted_rows = inserted_count
    batch.exact_duplicate_rows = exact_duplicate_count
    batch.suspected_duplicate_rows = suspected_duplicate_count
    batch.failed_rows = failed_count
    batch.completed_at = datetime.utcnow()
    batch.status = (
        BatchStatus.COMPLETED
        if exact_duplicate_count == 0 and suspected_duplicate_count == 0 and failed_count == 0
        else BatchStatus.COMPLETED_WITH_WARNINGS
    )
    db.add(batch)
    db.commit()
    db.refresh(batch)
    return batch


def get_batch_detail(db: Session, batch_id: int) -> UploadBatch | None:
    return db.scalar(
        select(UploadBatch)
        .options(selectinload(UploadBatch.duplicate_of), selectinload(UploadBatch.snapshots))
        .where(UploadBatch.id == batch_id)
    )


def get_upload_stats(db: Session) -> tuple[int, int]:
    shanghai_now = datetime.now(ZoneInfo("Asia/Shanghai"))
    today_start = shanghai_now.replace(hour=0, minute=0, second=0, microsecond=0).replace(tzinfo=None)
    today_end = shanghai_now.replace(hour=23, minute=59, second=59, microsecond=999999).replace(tzinfo=None)

    base_condition = UploadBatch.status != BatchStatus.DUPLICATE_FILE

    total_uploaded_files = db.scalar(
        select(func.count()).select_from(UploadBatch).where(base_condition)
    ) or 0
    today_uploaded_files = db.scalar(
        select(func.count())
        .select_from(UploadBatch)
        .where(
            base_condition,
            UploadBatch.uploaded_at >= today_start,
            UploadBatch.uploaded_at <= today_end,
        )
    ) or 0

    return total_uploaded_files, today_uploaded_files


def list_upload_batches(
    db: Session,
    *,
    keyword: str | None = None,
    skip: int = 0,
    limit: int = 10,
) -> tuple[list[UploadBatch], int]:
    statement = select(UploadBatch).order_by(UploadBatch.uploaded_at.desc(), UploadBatch.id.desc())

    if keyword:
        statement = statement.where(UploadBatch.file_name.contains(keyword.strip()))

    total = db.scalar(select(func.count()).select_from(statement.subquery())) or 0
    batches = db.scalars(statement.offset(skip).limit(limit)).all()
    return batches, total


def build_recommendation_query(
    *,
    candidate_name: str | None = None,
    recommender_name: str | None = None,
    reserve_category: str | None = None,
    recorded_from: str | None = None,
    recorded_to: str | None = None,
) -> Select[tuple[RecommendationRecord]]:
    statement = select(RecommendationRecord).order_by(RecommendationRecord.id.desc())

    if candidate_name:
        statement = statement.where(RecommendationRecord.candidate_name.contains(candidate_name.strip()))
    if recommender_name:
        statement = statement.where(RecommendationRecord.recommender_name.contains(recommender_name.strip()))
    if reserve_category:
        statement = statement.where(RecommendationRecord.reserve_category == reserve_category.strip())
    if recorded_from:
        statement = statement.where(RecommendationRecord.recorded_at.is_not(None), RecommendationRecord.recorded_at >= recorded_from)
    if recorded_to:
        statement = statement.where(RecommendationRecord.recorded_at.is_not(None), RecommendationRecord.recorded_at <= recorded_to)

    return statement


def list_recommendations(
    db: Session,
    *,
    candidate_name: str | None = None,
    recommender_name: str | None = None,
    reserve_category: str | None = None,
    recorded_from: str | None = None,
    recorded_to: str | None = None,
    skip: int = 0,
    limit: int = 20,
) -> tuple[list[RecommendationRecord], int]:
    statement = build_recommendation_query(
        candidate_name=candidate_name,
        recommender_name=recommender_name,
        reserve_category=reserve_category,
        recorded_from=recorded_from,
        recorded_to=recorded_to,
    )
    total = db.scalar(select(func.count()).select_from(statement.subquery())) or 0
    records = db.scalars(statement.offset(skip).limit(limit)).all()
    return records, total


def get_recommendation_stats(db: Session) -> dict[str, int]:
    unique_candidates = db.scalar(select(func.count(func.distinct(RecommendationRecord.candidate_name)))) or 0
    unique_recommenders = db.scalar(select(func.count(func.distinct(RecommendationRecord.recommender_name)))) or 0
    
    return {
        "unique_candidates": unique_candidates,
        "unique_recommenders": unique_recommenders,
        "metric_3": 0,
        "metric_4": 0,
    }


def get_recommendation_detail(db: Session, record_id: int) -> RecommendationRecord | None:
    return db.scalar(
        select(RecommendationRecord)
        .options(
            selectinload(RecommendationRecord.batch),
            selectinload(RecommendationRecord.snapshot),
        )
        .where(RecommendationRecord.id == record_id)
    )


def list_recommendations_for_export(
    db: Session,
    *,
    candidate_name: str | None = None,
    recommender_name: str | None = None,
    reserve_category: str | None = None,
    recorded_from: str | None = None,
    recorded_to: str | None = None,
) -> list[RecommendationRecord]:
    statement = build_recommendation_query(
        candidate_name=candidate_name,
        recommender_name=recommender_name,
        reserve_category=reserve_category,
        recorded_from=recorded_from,
        recorded_to=recorded_to,
    )
    return db.scalars(statement).all()


def delete_upload_batch(db: Session, batch_id: int) -> bool:
    batch = db.scalar(select(UploadBatch).where(UploadBatch.id == batch_id))
    if not batch:
        return False
    
    snapshots = db.scalars(select(RecordRawSnapshot).where(RecordRawSnapshot.batch_id == batch_id)).all()
    for snapshot in snapshots:
        if snapshot.recommendation_record_id:
            db.delete(db.scalar(select(RecommendationRecord).where(RecommendationRecord.id == snapshot.recommendation_record_id)))
        db.delete(snapshot)
    
    db.delete(batch)
    db.commit()
    return True
