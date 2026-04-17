from __future__ import annotations

import hashlib
from datetime import datetime
import re
from zoneinfo import ZoneInfo

from sqlalchemy import Select, func, select
from sqlalchemy.orm import Session, selectinload

from app.core.config import settings
from app.models import (
    BatchStatus,
    CandidateSameNameConfirmation,
    RecordRawSnapshot,
    RecommendationRecord,
    SnapshotStatus,
    UploadBatch,
)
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
MIN_QUANTITATIVE_SCORE = 0.0
MAX_QUANTITATIVE_SCORE = 10.0
QUANTITATIVE_FIELD_LABELS = {
    "prof_quant": "职业素养定量评价",
    "comp_quant": "专业能力定量评价",
    "innov_quant": "创新能力定量评价",
    "manage_quant": "管理能力定量评价",
    "title_quant": "职称技能定量评价",
    "exp_quant": "岗位经历定量评价",
}
QUANTITATIVE_OVERVIEW_FIELDS = [
    ("prof_quant", "职业素养"),
    ("comp_quant", "专业能力"),
    ("innov_quant", "创新能力"),
    ("manage_quant", "管理能力"),
    ("title_quant", "职称技能"),
    ("exp_quant", "岗位经历"),
]
ABILITY_LABELS = {
    "prof": "职业素养",
    "comp": "专业能力",
    "innov": "创新能力",
    "manage": "管理能力",
    "title": "职称技能",
    "exp": "岗位经历",
}
REPORT_TOP_LIMIT = 10
DUPLICATE_RECOMMENDATION_PAIR_REASON = "同一推荐人不能重复推荐同一被推荐人"


def _find_same_name_conflicts(
    db: Session,
    *,
    candidate_name: str,
    candidate_org_title: str,
) -> list[RecommendationRecord]:
    return db.scalars(
        select(RecommendationRecord)
        .where(
            RecommendationRecord.candidate_name == candidate_name,
            RecommendationRecord.candidate_org_title != candidate_org_title,
        )
        .order_by(RecommendationRecord.id.asc())
    ).all()


def _build_recommendation_pair_fingerprint(data: dict[str, object]) -> str:
    parts = [
        normalize_text(data.get("recommender_name")),
        normalize_text(data.get("recommender_org_title")),
        normalize_text(data.get("candidate_name")),
        normalize_text(data.get("candidate_org_title")),
    ]
    return "|".join(parts)


def _find_existing_recommendation_pair(
    db: Session,
    *,
    normalized_data: dict[str, str],
) -> RecommendationRecord | None:
    return db.scalar(
        select(RecommendationRecord)
        .where(
            RecommendationRecord.recommender_name == normalized_data["recommender_name"],
            RecommendationRecord.recommender_org_title == normalized_data["recommender_org_title"],
            RecommendationRecord.candidate_name == normalized_data["candidate_name"],
            RecommendationRecord.candidate_org_title == normalized_data["candidate_org_title"],
        )
        .order_by(RecommendationRecord.id.asc())
    )


def _normalize_snapshot_data(snapshot: RecordRawSnapshot) -> dict[str, str]:
    if snapshot.normalized_data:
        return dict(snapshot.normalized_data)

    raw_data = snapshot.raw_data or {}
    normalized_data = {
        "recommender_name": normalize_text(raw_data.get("recommender_name")),
        "recommender_org_title": normalize_text(raw_data.get("recommender_org_title")),
        "reserve_category": normalize_text(raw_data.get("reserve_category")),
        "candidate_name": normalize_text(raw_data.get("candidate_name")),
        "candidate_org_title": normalize_text(raw_data.get("candidate_org_title")),
        "recorded_at": normalize_datetime_value(raw_data.get("recorded_at")),
    }
    for ability_key, (qual_field, quant_field) in ABILITY_FIELD_MAP.items():
        normalized_data[qual_field] = normalize_text(raw_data.get(qual_field))
        normalized_data[quant_field] = normalize_text(raw_data.get(quant_field))
    normalized_data["recorder_name"] = normalize_text(raw_data.get("recorder_name"))
    normalized_data["remark"] = normalize_text(raw_data.get("remark"))
    normalized_data["sequence_number"] = normalize_text(raw_data.get("sequence_number"))
    return normalized_data


def refresh_upload_batch_statuses(db: Session) -> int:
    batches = db.scalars(
        select(UploadBatch)
        .options(selectinload(UploadBatch.snapshots))
        .where(UploadBatch.status != BatchStatus.DUPLICATE_FILE)
        .order_by(UploadBatch.uploaded_at.asc(), UploadBatch.id.asc())
    ).all()

    seen_exact_fingerprints: set[str] = set()
    seen_recommendation_pairs: set[str] = set()
    changed_batches = 0

    for batch in batches:
        snapshots = sorted(batch.snapshots, key=lambda item: (item.row_number, item.id))
        if not snapshots:
            continue

        batch_changed = False
        inserted_count = 0
        exact_duplicate_count = 0
        suspected_duplicate_count = 0
        failed_count = 0

        for snapshot in snapshots:
            normalized_data = _normalize_snapshot_data(snapshot)
            missing_fields = _validate_required_fields(normalized_data)
            invalid_quantitative_fields = _validate_quantitative_fields(normalized_data)
            exact_fingerprint = build_exact_fingerprint(normalized_data)
            recommendation_pair = _build_recommendation_pair_fingerprint(normalized_data)
            is_existing_pair_failure = snapshot.failure_reason == DUPLICATE_RECOMMENDATION_PAIR_REASON

            next_status = snapshot.status
            next_failure_reason = snapshot.failure_reason

            if missing_fields:
                next_status = SnapshotStatus.FAILED
                next_failure_reason = f"关键字段缺失: {', '.join(missing_fields)}"
            elif invalid_quantitative_fields:
                next_status = SnapshotStatus.FAILED
                next_failure_reason = (
                    "定量评价必须为 0 到 10 之间的数字: "
                    f"{', '.join(invalid_quantitative_fields)}"
                )
            elif snapshot.status == SnapshotStatus.EXACT_DUPLICATE or exact_fingerprint in seen_exact_fingerprints:
                next_status = SnapshotStatus.EXACT_DUPLICATE
                next_failure_reason = None
            elif snapshot.status == SnapshotStatus.FAILED and not is_existing_pair_failure:
                next_status = SnapshotStatus.FAILED
            elif recommendation_pair in seen_recommendation_pairs:
                next_status = SnapshotStatus.FAILED
                next_failure_reason = DUPLICATE_RECOMMENDATION_PAIR_REASON
                snapshot.exact_duplicate_record_id = None
            else:
                next_status = (
                    SnapshotStatus.INSERTED_WITH_WARNING
                    if snapshot.status == SnapshotStatus.INSERTED_WITH_WARNING
                    else SnapshotStatus.INSERTED
                )
                next_failure_reason = None

            if snapshot.status != next_status or snapshot.failure_reason != next_failure_reason:
                snapshot.status = next_status
                snapshot.failure_reason = next_failure_reason
                batch_changed = True

            if next_status == SnapshotStatus.EXACT_DUPLICATE:
                exact_duplicate_count += 1
                continue

            if next_status == SnapshotStatus.FAILED:
                failed_count += 1
                continue

            inserted_count += 1
            seen_exact_fingerprints.add(exact_fingerprint)
            seen_recommendation_pairs.add(recommendation_pair)

            if next_status == SnapshotStatus.INSERTED_WITH_WARNING:
                suspected_duplicate_count += 1

        next_batch_status = (
            BatchStatus.COMPLETED
            if exact_duplicate_count == 0 and suspected_duplicate_count == 0 and failed_count == 0
            else BatchStatus.COMPLETED_WITH_WARNINGS
        )

        if (
            batch.total_rows != len(snapshots)
            or batch.inserted_rows != inserted_count
            or batch.exact_duplicate_rows != exact_duplicate_count
            or batch.suspected_duplicate_rows != suspected_duplicate_count
            or batch.failed_rows != failed_count
            or batch.status != next_batch_status
        ):
            batch.total_rows = len(snapshots)
            batch.inserted_rows = inserted_count
            batch.exact_duplicate_rows = exact_duplicate_count
            batch.suspected_duplicate_rows = suspected_duplicate_count
            batch.failed_rows = failed_count
            batch.status = next_batch_status
            batch_changed = True

        if batch_changed:
            db.add(batch)
            changed_batches += 1

    if changed_batches:
        db.commit()

    return changed_batches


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
    score = float(text)
    if score < MIN_QUANTITATIVE_SCORE or score > MAX_QUANTITATIVE_SCORE:
        return None
    return score


def _validate_quantitative_fields(normalized_data: dict[str, str]) -> list[str]:
    invalid_fields: list[str] = []
    for field_name, label in QUANTITATIVE_FIELD_LABELS.items():
        if not normalize_text(normalized_data.get(field_name)):
            continue
        if _parse_quantitative_score(normalized_data.get(field_name)) is None:
            invalid_fields.append(label)
    return invalid_fields


def _build_org_titles_signature(org_titles: list[str]) -> str:
    normalized = sorted({normalize_text(org_title) for org_title in org_titles if normalize_text(org_title)})
    return "|".join(normalized)


def _get_quantitative_level(score: float) -> str:
    if score >= 9:
        return "excellent"
    if score >= 7:
        return "good"
    return "average"


def _compute_summary_overall_average(summary: dict) -> float | None:
    averages = [
        summary[ability_key]["quantitative"]["average"]
        for ability_key in ABILITY_FIELD_MAP
        if summary[ability_key]["quantitative"]["average"] is not None
    ]
    if not averages:
        return None
    return round(sum(averages) / len(averages), 1)


def _get_same_name_status(summary: dict) -> str:
    if not summary["same_name_conflict"]:
        return "normal"
    return "confirmed" if summary["same_name_confirmed"] else "pending"


def _count_missing_ability_fields(summary: dict) -> tuple[int, int]:
    missing_qualitative_count = 0
    missing_quantitative_count = 0
    for ability_key in ABILITY_FIELD_MAP:
        if summary[ability_key]["qualitative"]["filled_count"] == 0:
            missing_qualitative_count += 1
        if summary[ability_key]["quantitative"]["score_count"] == 0:
            missing_quantitative_count += 1
    return missing_qualitative_count, missing_quantitative_count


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


def _query_recommendation_records(
    db: Session,
    *,
    reserve_category: str | None = None,
    with_batch: bool = False,
) -> list[RecommendationRecord]:
    statement = select(RecommendationRecord)
    if with_batch:
        statement = statement.options(selectinload(RecommendationRecord.batch))
    statement = statement.order_by(RecommendationRecord.id.desc())
    if reserve_category:
        statement = statement.where(RecommendationRecord.reserve_category == reserve_category.strip())
    return db.scalars(statement).all()


def _build_recommender_ranking(records: list[RecommendationRecord]) -> list[dict]:
    grouped: dict[tuple[str, str], dict] = {}

    for record in records:
        key = (record.recommender_name, record.recommender_org_title)
        current = grouped.setdefault(
            key,
            {
                "recommender_name": record.recommender_name,
                "recommender_org_title": record.recommender_org_title,
                "record_count": 0,
                "candidate_keys": set(),
                "scores": [],
            },
        )
        current["record_count"] += 1
        current["candidate_keys"].add((record.candidate_name, record.candidate_org_title))
        for _, (_, quant_field) in ABILITY_FIELD_MAP.items():
            score = _parse_quantitative_score(getattr(record, quant_field))
            if score is not None:
                current["scores"].append(score)

    ranking = []
    for item in grouped.values():
        scores = item["scores"]
        ranking.append(
            {
                "recommender_name": item["recommender_name"],
                "recommender_org_title": item["recommender_org_title"],
                "record_count": item["record_count"],
                "candidate_count": len(item["candidate_keys"]),
                "overall_average": round(sum(scores) / len(scores), 1) if scores else None,
            }
        )

    ranking.sort(
        key=lambda item: (
            -item["record_count"],
            -(item["candidate_count"]),
            -(item["overall_average"] if item["overall_average"] is not None else -1),
            item["recommender_name"],
        )
    )

    for index, item in enumerate(ranking[:REPORT_TOP_LIMIT], start=1):
        item["rank"] = index
    return ranking[:REPORT_TOP_LIMIT]


def _aggregate_candidate_summaries(
    records: list[RecommendationRecord],
    *,
    recommender_name: str | None = None,
    confirmations: dict[str, CandidateSameNameConfirmation] | None = None,
) -> list[dict]:
    grouped_records: dict[tuple[str, str], list[RecommendationRecord]] = {}

    for record in records:
        group_key = (record.candidate_name, record.candidate_org_title)
        grouped_records.setdefault(group_key, []).append(record)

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
        latest_record = max(group, key=lambda item: item.id)

        summary = {
            "summary_index": 0,
            "candidate_name": candidate_name,
            "candidate_org_title": candidate_org_title,
            "reserve_categories": _unique_preserve_order([record.reserve_category for record in group]),
            "recommender_count": len(recommender_items),
            "recommenders": recommender_items,
            "recorder_names": _unique_preserve_order([normalize_text(record.recorder_name) for record in group]),
            "recorded_at_values": _unique_preserve_order([normalize_text(record.recorded_at) for record in group]),
            "remarks": _unique_preserve_order([normalize_text(record.remark) for record in group]),
            "source_records": [
                {
                    "id": record.id,
                    "batch_id": record.batch_id,
                    "batch_file_name": record.batch.file_name if record.batch else None,
                    "row_number": record.row_number,
                    "recommender_name": record.recommender_name,
                    "recommender_org_title": record.recommender_org_title,
                    "candidate_org_title": record.candidate_org_title,
                    "recorder_name": record.recorder_name,
                    "recorded_at": record.recorded_at,
                    "remark": record.remark,
                }
                for record in group
            ],
            "source_record_count": len(group),
            "same_name_conflict": False,
            "same_name_confirmed": False,
            "same_name_org_titles": [],
            "same_name_related_summaries": [],
            "latest_record_id": latest_record.id,
            "latest_created_at": latest_record.created_at,
        }
        for ability_key, (qual_field, quant_field) in ABILITY_FIELD_MAP.items():
            summary[ability_key] = _build_ability_summary(group, qual_field, quant_field)
        summaries.append(summary)

    summaries.sort(key=lambda item: item["latest_record_id"], reverse=True)
    for index, summary in enumerate(summaries, start=1):
        summary["summary_index"] = index

    summaries_by_name: dict[str, list[dict]] = {}
    for summary in summaries:
        summaries_by_name.setdefault(summary["candidate_name"], []).append(summary)

    for candidate_name, related_summaries in summaries_by_name.items():
        if len(related_summaries) <= 1:
            continue

        same_name_org_titles = _unique_preserve_order([item["candidate_org_title"] for item in related_summaries])
        org_titles_signature = _build_org_titles_signature(same_name_org_titles)
        confirmation = confirmations.get(candidate_name) if confirmations else None
        is_confirmed = bool(
            confirmation
            and confirmation.org_titles_signature == org_titles_signature
        )
        max_record_count = max(item["source_record_count"] for item in related_summaries)
        dominant_summaries = [item for item in related_summaries if item["source_record_count"] == max_record_count]

        for summary in related_summaries:
            summary["same_name_org_titles"] = same_name_org_titles
            summary["same_name_confirmed"] = is_confirmed
            if is_confirmed:
                summary["same_name_conflict"] = True
            elif len(dominant_summaries) == 1:
                summary["same_name_conflict"] = summary is not dominant_summaries[0]
            else:
                summary["same_name_conflict"] = True

        related_summary_refs = [
            {
                "summary_index": item["summary_index"],
                "candidate_org_title": item["candidate_org_title"],
                "recommender_count": item["recommender_count"],
                "file_names": _unique_preserve_order(
                    [record["batch_file_name"] for record in item["source_records"] if record["batch_file_name"]]
                ),
                "is_current": False,
            }
            for item in related_summaries
        ]

        for summary in related_summaries:
            summary["same_name_related_summaries"] = [
                {
                    **item,
                    "is_current": item["summary_index"] == summary["summary_index"],
                }
                for item in related_summary_refs
            ]

    for summary in summaries:
        summary.pop("source_record_count", None)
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

        invalid_quantitative_fields = _validate_quantitative_fields(normalized_data)
        if invalid_quantitative_fields:
            failed_count += 1
            db.add(
                _build_snapshot(
                    batch_id=batch.id,
                    parsed_row=parsed_row,
                    status=SnapshotStatus.FAILED,
                    normalized_data=normalized_data,
                    failure_reason=(
                        "定量评价必须为 0 到 10 之间的数字: "
                        f"{', '.join(invalid_quantitative_fields)}"
                    ),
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

        recommendation_pair_match = _find_existing_recommendation_pair(db, normalized_data=normalized_data)
        if recommendation_pair_match:
            failed_count += 1
            db.add(
                _build_snapshot(
                    batch_id=batch.id,
                    parsed_row=parsed_row,
                    status=SnapshotStatus.FAILED,
                    normalized_data=normalized_data,
                    failure_reason=DUPLICATE_RECOMMENDATION_PAIR_REASON,
                )
            )
            continue

        suspected_matches = _find_same_name_conflicts(
            db,
            candidate_name=normalized_data["candidate_name"],
            candidate_org_title=normalized_data["candidate_org_title"],
        )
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
    statement = select(RecommendationRecord).options(selectinload(RecommendationRecord.batch)).order_by(RecommendationRecord.id.desc())
    if candidate_name:
        statement = statement.where(RecommendationRecord.candidate_name.contains(candidate_name.strip()))

    records = db.scalars(statement).all()
    confirmation_names = {record.candidate_name for record in records}
    confirmations = {
        item.candidate_name: item
        for item in db.scalars(
            select(CandidateSameNameConfirmation).where(CandidateSameNameConfirmation.candidate_name.in_(confirmation_names))
        ).all()
    } if confirmation_names else {}
    summaries = _aggregate_candidate_summaries(records, recommender_name=recommender_name, confirmations=confirmations)
    total = len(summaries)
    return summaries[skip : skip + limit], total


def list_candidate_summaries_for_export(
    db: Session,
    *,
    candidate_name: str | None = None,
    recommender_name: str | None = None,
) -> list[dict]:
    statement = select(RecommendationRecord).options(selectinload(RecommendationRecord.batch)).order_by(RecommendationRecord.id.desc())
    if candidate_name:
        statement = statement.where(RecommendationRecord.candidate_name.contains(candidate_name.strip()))

    records = db.scalars(statement).all()
    confirmation_names = {record.candidate_name for record in records}
    confirmations = {
        item.candidate_name: item
        for item in db.scalars(
            select(CandidateSameNameConfirmation).where(CandidateSameNameConfirmation.candidate_name.in_(confirmation_names))
        ).all()
    } if confirmation_names else {}
    return _aggregate_candidate_summaries(records, recommender_name=recommender_name, confirmations=confirmations)


def get_candidate_summary_by_record_id(db: Session, record_id: int) -> dict | None:
    reference_record = db.scalar(
        select(RecommendationRecord)
        .options(selectinload(RecommendationRecord.batch))
        .where(RecommendationRecord.id == record_id)
    )
    if not reference_record:
        return None

    related_records = db.scalars(
        select(RecommendationRecord)
        .options(selectinload(RecommendationRecord.batch))
        .where(RecommendationRecord.candidate_name == reference_record.candidate_name)
        .order_by(RecommendationRecord.id.desc())
    ).all()
    confirmations = {
        item.candidate_name: item
        for item in db.scalars(
            select(CandidateSameNameConfirmation).where(
                CandidateSameNameConfirmation.candidate_name == reference_record.candidate_name
            )
        ).all()
    }
    summaries = _aggregate_candidate_summaries(related_records, confirmations=confirmations)
    for summary in summaries:
        if (
            summary["candidate_name"] == reference_record.candidate_name
            and summary["candidate_org_title"] == reference_record.candidate_org_title
        ):
            return summary
    return None


def get_candidate_summary_stats(db: Session) -> dict:
    records = db.scalars(select(RecommendationRecord)).all()
    unique_candidates = len({(record.candidate_name, record.candidate_org_title) for record in records})
    unique_recommenders = len({(record.recommender_name, record.recommender_org_title) for record in records})

    quantitative_overview: list[dict[str, str | float | int | None]] = []
    for field_name, label in QUANTITATIVE_OVERVIEW_FIELDS:
        scores = [
            score
            for score in (_parse_quantitative_score(getattr(record, field_name)) for record in records)
            if score is not None
        ]
        quantitative_overview.append(
            {
                "key": field_name,
                "label": label,
                "average": round(sum(scores) / len(scores), 1) if scores else None,
                "score_count": len(scores),
            }
        )

    return {
        "unique_candidates": unique_candidates,
        "unique_recommenders": unique_recommenders,
        "quantitative_overview": quantitative_overview,
        "metric_3": 0,
        "metric_4": 0,
    }


def get_reports_overview(db: Session, *, reserve_category: str | None = None) -> dict:
    all_records = _query_recommendation_records(db)
    filtered_records = _query_recommendation_records(db, reserve_category=reserve_category, with_batch=True)
    confirmation_names = {record.candidate_name for record in filtered_records}
    confirmations = (
        {
            item.candidate_name: item
            for item in db.scalars(
                select(CandidateSameNameConfirmation).where(CandidateSameNameConfirmation.candidate_name.in_(confirmation_names))
            ).all()
        }
        if confirmation_names
        else {}
    )
    candidate_summaries = _aggregate_candidate_summaries(filtered_records, confirmations=confirmations)

    unique_candidates = len(candidate_summaries)
    total_records = len(filtered_records)
    unique_recommenders = len({(record.recommender_name, record.recommender_org_title) for record in filtered_records})
    pending_same_name_count = sum(
        1 for summary in candidate_summaries if summary["same_name_conflict"] and not summary["same_name_confirmed"]
    )
    confirmed_same_name_count = sum(1 for summary in candidate_summaries if summary["same_name_confirmed"])

    ability_overview: list[dict] = []
    for ability_key, (_, quant_field) in ABILITY_FIELD_MAP.items():
        scores = [
            score for score in (_parse_quantitative_score(getattr(record, quant_field)) for record in filtered_records) if score is not None
        ]
        level_counts = {"excellent": 0, "good": 0, "average": 0}
        for score in scores:
            level_counts[_get_quantitative_level(score)] += 1
        ability_overview.append(
            {
                "key": ability_key,
                "label": ABILITY_LABELS[ability_key],
                "average": round(sum(scores) / len(scores), 1) if scores else None,
                "score_count": len(scores),
                "levels": [
                    {"level_key": "excellent", "label": "优秀", "count": level_counts["excellent"]},
                    {"level_key": "good", "label": "良好", "count": level_counts["good"]},
                    {"level_key": "average", "label": "一般", "count": level_counts["average"]},
                ],
            }
        )

    candidate_ranking = []
    for summary in candidate_summaries:
        candidate_ranking.append(
            {
                "candidate_name": summary["candidate_name"],
                "candidate_org_title": summary["candidate_org_title"],
                "reserve_categories": summary["reserve_categories"],
                "recommender_count": summary["recommender_count"],
                "overall_average": _compute_summary_overall_average(summary),
                "same_name_status": _get_same_name_status(summary),
                "latest_created_at": summary["latest_created_at"],
            }
        )
    candidate_ranking.sort(
        key=lambda item: (
            -item["recommender_count"],
            -(item["overall_average"] if item["overall_average"] is not None else -1),
            -item["latest_created_at"].timestamp(),
        )
    )
    for index, item in enumerate(candidate_ranking[:REPORT_TOP_LIMIT], start=1):
        item["rank"] = index
    candidate_ranking = candidate_ranking[:REPORT_TOP_LIMIT]

    recommender_ranking = _build_recommender_ranking(filtered_records)

    problem_candidates = []
    missing_qualitative_count = 0
    missing_quantitative_count = 0
    for summary in candidate_summaries:
        missing_qualitative_fields, missing_quantitative_fields = _count_missing_ability_fields(summary)
        if missing_qualitative_fields > 0:
            missing_qualitative_count += 1
        if missing_quantitative_fields > 0:
            missing_quantitative_count += 1
        issue_count = missing_qualitative_fields + missing_quantitative_fields
        if summary["same_name_conflict"]:
            issue_count += 1
        if issue_count == 0:
            continue
        problem_candidates.append(
            {
                "candidate_name": summary["candidate_name"],
                "candidate_org_title": summary["candidate_org_title"],
                "issue_count": issue_count,
                "same_name_status": _get_same_name_status(summary),
                "missing_qualitative_count": missing_qualitative_fields,
                "missing_quantitative_count": missing_quantitative_fields,
            }
        )
    problem_candidates.sort(
        key=lambda item: (
            -item["issue_count"],
            -item["missing_qualitative_count"],
            -item["missing_quantitative_count"],
            item["candidate_name"],
        )
    )
    for index, item in enumerate(problem_candidates[:REPORT_TOP_LIMIT], start=1):
        item["rank"] = index
    problem_candidates = problem_candidates[:REPORT_TOP_LIMIT]

    reserve_category_options = _unique_preserve_order([record.reserve_category for record in all_records])
    average_per_candidate = round(total_records / unique_candidates, 1) if unique_candidates else 0.0

    return {
        "reserve_category_options": reserve_category_options,
        "overview_cards": [
            {
                "key": "unique_candidates",
                "label": "被推荐人数量",
                "value": float(unique_candidates),
                "suffix": "人",
                "description": "按姓名 + 单位与职务去重",
            },
            {
                "key": "recommendation_records",
                "label": "推荐记录数",
                "value": float(total_records),
                "suffix": "条",
                "description": "当前筛选范围内的原始推荐记录",
            },
            {
                "key": "unique_recommenders",
                "label": "推荐人数量",
                "value": float(unique_recommenders),
                "suffix": "人",
                "description": "按推荐人姓名 + 单位与职务去重",
            },
            {
                "key": "average_per_candidate",
                "label": "平均每人被推荐次数",
                "value": average_per_candidate,
                "suffix": "次",
                "description": "推荐记录数 / 去重被推荐人数",
            },
            {
                "key": "pending_same_name",
                "label": "待核实重名人数",
                "value": float(pending_same_name_count),
                "suffix": "人",
                "description": "同名但单位与职务待核实",
            },
        ],
        "ability_overview": ability_overview,
        "candidate_ranking": candidate_ranking,
        "recommender_ranking": recommender_ranking,
        "data_quality": {
            "pending_same_name_count": pending_same_name_count,
            "confirmed_same_name_count": confirmed_same_name_count,
            "missing_qualitative_count": missing_qualitative_count,
            "missing_quantitative_count": missing_quantitative_count,
            "problem_candidates": problem_candidates,
        },
    }


def update_candidate_org_title_for_summary(
    db: Session,
    *,
    record_ids: list[int],
    candidate_name: str,
    current_candidate_org_title: str,
    next_candidate_org_title: str,
) -> int:
    normalized_next_org_title = normalize_text(next_candidate_org_title)
    if not normalized_next_org_title:
        raise ValueError("被推荐人单位与职务不能为空")

    normalized_current_org_title = normalize_text(current_candidate_org_title)
    candidate_records = db.scalars(
        select(RecommendationRecord).where(
            RecommendationRecord.id.in_(record_ids),
            RecommendationRecord.candidate_name == candidate_name,
            RecommendationRecord.candidate_org_title == normalized_current_org_title,
        )
    ).all()
    if not candidate_records:
        raise LookupError("未找到可修正的推荐记录，可能已经被其他人更新")

    for record in candidate_records:
        normalized_data = {
            "recommender_name": record.recommender_name,
            "recommender_org_title": record.recommender_org_title,
            "reserve_category": record.reserve_category,
            "candidate_name": record.candidate_name,
            "candidate_org_title": normalized_next_org_title,
        }
        next_exact_fingerprint = build_exact_fingerprint(normalized_data)
        existing = db.scalar(
            select(RecommendationRecord).where(
                RecommendationRecord.exact_fingerprint == next_exact_fingerprint,
                RecommendationRecord.id != record.id,
            )
        )
        if existing:
            raise ValueError("修正后会与现有记录完全重复，请先核对是否为重复推荐记录")

    for record in candidate_records:
        normalized_data = {
            "recommender_name": record.recommender_name,
            "recommender_org_title": record.recommender_org_title,
            "reserve_category": record.reserve_category,
            "candidate_name": record.candidate_name,
            "candidate_org_title": normalized_next_org_title,
        }
        record.candidate_org_title = normalized_next_org_title
        record.exact_fingerprint = build_exact_fingerprint(normalized_data)
        record.suspected_fingerprint = build_suspected_fingerprint(normalized_data)
        db.add(record)

        if record.snapshot and record.snapshot.normalized_data:
            record.snapshot.normalized_data = {
                **record.snapshot.normalized_data,
                "candidate_org_title": normalized_next_org_title,
            }
            db.add(record.snapshot)

    db.commit()
    return len(candidate_records)


def confirm_candidate_same_name(db: Session, *, candidate_name: str, org_titles: list[str]) -> None:
    normalized_candidate_name = normalize_text(candidate_name)
    if not normalized_candidate_name:
        raise ValueError("被推荐人姓名不能为空")

    normalized_org_titles = _unique_preserve_order([normalize_text(item) for item in org_titles if normalize_text(item)])
    if len(normalized_org_titles) < 2:
        raise ValueError("至少需要两个不同的单位与职务才能确认重名")

    current_org_titles = _unique_preserve_order(
        db.scalars(
            select(RecommendationRecord.candidate_org_title)
            .where(RecommendationRecord.candidate_name == normalized_candidate_name)
            .order_by(RecommendationRecord.id.desc())
        ).all()
    )
    current_signature = _build_org_titles_signature(current_org_titles)
    request_signature = _build_org_titles_signature(normalized_org_titles)

    if current_signature != request_signature or len(current_org_titles) < 2:
        raise LookupError("当前重名信息已变化，请刷新列表后重新确认")

    confirmation = db.scalar(
        select(CandidateSameNameConfirmation).where(CandidateSameNameConfirmation.candidate_name == normalized_candidate_name)
    )
    if not confirmation:
        confirmation = CandidateSameNameConfirmation(
            candidate_name=normalized_candidate_name,
            org_titles_signature=current_signature,
            org_titles=current_org_titles,
        )
    else:
        confirmation.org_titles_signature = current_signature
        confirmation.org_titles = current_org_titles

    db.add(confirmation)
    db.commit()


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
