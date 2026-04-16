from __future__ import annotations

import hashlib
from datetime import datetime
import re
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

ABILITY_FIELD_MAP = {
    "prof": ("prof_qual", "prof_quant"),
    "comp": ("comp_qual", "comp_quant"),
    "innov": ("innov_qual", "innov_quant"),
    "manage": ("manage_qual", "manage_quant"),
    "title": ("title_qual", "title_quant"),
    "exp": ("exp_qual", "exp_quant"),
}

SCORE_RE = re.compile(r"^-?\d+(?:\.\d+)?$")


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


def _unique_preserve_order(values: list[str]) -> list[str]:
    seen: set[str] = set()
    result: list[str] = []
    for value in values:
        if not value or value in seen:
            continue
        seen.add(value)
        result.append(value)
    return result


def _parse_quantitative_score(value: str | None) -> float | None:
    text = normalize_text(value)
    if not text or not SCORE_RE.match(text):
        return None
    return float(text)


def _build_ability_summary(records: list[RecommendationRecord], qual_field: str, quant_field: str) -> dict:
    qualitative_items: list[dict[str, str]] = []
    quantitative_items: list[dict[str, str | float]] = []
    quantitative_scores: list[float] = []

    for record in records:
        qualitative_text = normalize_text(getattr(record, qual_field))
        if qualitative_text:
            qualitative_items.append(
                {
                    "recommender_name": record.recommender_name,
                    "recommender_org_title": record.recommender_org_title,
                    "text": qualitative_text,
                }
            )

        quantitative_score = _parse_quantitative_score(getattr(record, quant_field))
        if quantitative_score is not None:
            quantitative_scores.append(quantitative_score)
            quantitative_items.append(
                {
                    "recommender_name": record.recommender_name,
                    "recommender_org_title": record.recommender_org_title,
                    "score": quantitative_score,
                }
            )

    average = round(sum(quantitative_scores) / len(quantitative_scores), 1) if quantitative_scores else None
    return {
        "qualitative": {
            "filled_count": len(qualitative_items),
            "items": qualitative_items,
        },
        "quantitative": {
            "average": average,
            "score_count": len(quantitative_items),
            "items": quantitative_items,
        },
    }


def _aggregate_candidate_summaries(
    records: list[RecommendationRecord],
    *,
    recommender_name: str | None = None,
) -> list[dict]:
    grouped_records: dict[tuple[str, str], list[RecommendationRecord]] = {}
    name_to_orgs: dict[str, list[str]] = {}

    for record in records:
        group_key = (record.candidate_name, record.candidate_org_title)
        grouped_records.setdefault(group_key, []).append(record)
        name_to_orgs.setdefault(record.candidate_name, []).append(record.candidate_org_title)

    recommender_filter = normalize_text(recommender_name).lower()
    summaries: list[dict] = []

    for (candidate_name, candidate_org_title), group in grouped_records.items():
        if recommender_filter:
            matched = any(recommender_filter in record.recommender_name.lower() for record in group)
            if not matched:
                continue

        recommenders = _unique_preserve_order(
            [f"{record.recommender_name}\t{record.recommender_org_title}" for record in group]
        )
        recommender_items = [
            {
                "name": value.split("\t", 1)[0],
                "org_title": value.split("\t", 1)[1],
            }
            for value in recommenders
        ]
        same_name_org_titles = _unique_preserve_order(name_to_orgs.get(candidate_name, []))
        latest_record = max(group, key=lambda item: item.id)

        summary = {
            "candidate_name": candidate_name,
            "candidate_org_title": candidate_org_title,
            "reserve_categories": _unique_preserve_order([record.reserve_category for record in group]),
            "recommender_count": len(recommender_items),
            "recommenders": recommender_items,
            "same_name_conflict": len(same_name_org_titles) > 1,
            "same_name_org_titles": same_name_org_titles,
            "latest_record_id": latest_record.id,
            "latest_created_at": latest_record.created_at,
        }
        for ability_key, (qual_field, quant_field) in ABILITY_FIELD_MAP.items():
            summary[ability_key] = _build_ability_summary(group, qual_field, quant_field)
        summaries.append(summary)

    summaries.sort(key=lambda item: item["latest_record_id"], reverse=True)
    return summaries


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


def list_candidate_summaries(
    db: Session,
    *,
    candidate_name: str | None = None,
    recommender_name: str | None = None,
    skip: int = 0,
    limit: int = 20,
) -> tuple[list[dict], int]:
    statement = select(RecommendationRecord).order_by(RecommendationRecord.id.desc())
    if candidate_name:
        statement = statement.where(RecommendationRecord.candidate_name.contains(candidate_name.strip()))

    records = db.scalars(statement).all()
    summaries = _aggregate_candidate_summaries(records, recommender_name=recommender_name)
    total = len(summaries)
    return summaries[skip : skip + limit], total


def list_candidate_summaries_for_export(
    db: Session,
    *,
    candidate_name: str | None = None,
    recommender_name: str | None = None,
) -> list[dict]:
    statement = select(RecommendationRecord).order_by(RecommendationRecord.id.desc())
    if candidate_name:
        statement = statement.where(RecommendationRecord.candidate_name.contains(candidate_name.strip()))

    records = db.scalars(statement).all()
    return _aggregate_candidate_summaries(records, recommender_name=recommender_name)


def get_candidate_summary_stats(db: Session) -> dict[str, int]:
    rows = db.execute(
        select(
            RecommendationRecord.candidate_name,
            RecommendationRecord.candidate_org_title,
            RecommendationRecord.recommender_name,
            RecommendationRecord.recommender_org_title,
        )
    ).all()
    unique_candidates = len({(row[0], row[1]) for row in rows})
    unique_recommenders = len({(row[2], row[3]) for row in rows})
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
