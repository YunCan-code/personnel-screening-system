from io import BytesIO
from pathlib import Path

from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker
from openpyxl import Workbook

from app.db.base import Base
from app.models import BatchStatus, RecommendationRecord, RecordRawSnapshot, SnapshotStatus, UploadBatch
from app.services.import_service import (
    DUPLICATE_RECOMMENDATION_PAIR_REASON,
    import_excel_file,
    list_recommendations,
    refresh_upload_batch_statuses,
)
from app.services.normalization import build_exact_fingerprint


SAMPLE_FILE = Path(__file__).resolve().parents[2] / "样例文档" / "新建文档.xlsx"


def _create_session() -> Session:
    engine = create_engine("sqlite+pysqlite:///:memory:", future=True)
    Base.metadata.create_all(bind=engine)
    session_factory = sessionmaker(bind=engine, future=True)
    return session_factory()


def _build_workbook(rows: list[dict[str, object]]) -> bytes:
    wb = Workbook()
    ws = wb.active

    column_order = [
        "sequence_number",
        "recommender_name",
        "recommender_org_title",
        "reserve_category",
        "candidate_name",
        "candidate_org_title",
        "prof_qual",
        "prof_quant",
        "comp_qual",
        "comp_quant",
        "innov_qual",
        "innov_quant",
        "manage_qual",
        "manage_quant",
        "title_qual",
        "title_quant",
        "exp_qual",
        "exp_quant",
        "recorder_name",
        "recorded_at",
        "remark",
    ]

    for index, row in enumerate(rows, start=4):
        for column_index, field_name in enumerate(column_order, start=1):
            ws.cell(row=index, column=column_index, value=row.get(field_name))

    stream = BytesIO()
    wb.save(stream)
    return stream.getvalue()


def test_import_excel_deduplicates_file_and_records():
    session = _create_session()
    content = SAMPLE_FILE.read_bytes()

    first_batch = import_excel_file(session, file_name="新建文档.xlsx", file_bytes=content, uploader="tester")
    assert first_batch.inserted_rows > 0
    first_batch_record_count = first_batch.inserted_rows

    second_batch = import_excel_file(session, file_name="新建文档.xlsx", file_bytes=content, uploader="tester")
    assert second_batch.status.value == "duplicate_file"

    records, total = list_recommendations(session, limit=20)
    assert total == first_batch_record_count
    assert len(records) == first_batch_record_count


def test_import_excel_rejects_duplicate_recommendation_pair():
    session = _create_session()
    content = _build_workbook(
        [
            {
                "sequence_number": "1",
                "recommender_name": "张三",
                "recommender_org_title": "组织部部长",
                "reserve_category": "四级正职",
                "candidate_name": "李四",
                "candidate_org_title": "财务部经理",
                "prof_quant": "8",
            },
            {
                "sequence_number": "2",
                "recommender_name": "张三",
                "recommender_org_title": "组织部部长",
                "reserve_category": "四级副职",
                "candidate_name": "李四",
                "candidate_org_title": "财务部经理",
                "prof_quant": "9",
            },
        ]
    )

    batch = import_excel_file(session, file_name="重复推荐关系.xlsx", file_bytes=content, uploader="tester")
    refreshed_batch = session.get(UploadBatch, batch.id)

    assert batch.status == BatchStatus.COMPLETED_WITH_WARNINGS
    assert batch.inserted_rows == 1
    assert batch.failed_rows == 1
    assert refreshed_batch is not None
    snapshots = sorted(refreshed_batch.snapshots, key=lambda item: item.row_number)
    assert len(snapshots) == 2
    assert snapshots[1].status == SnapshotStatus.FAILED
    assert snapshots[1].failure_reason == DUPLICATE_RECOMMENDATION_PAIR_REASON

    records, total = list_recommendations(session, limit=20)
    assert total == 1
    assert len(records) == 1


def test_refresh_upload_batch_statuses_updates_existing_batch_status():
    session = _create_session()

    legacy_batch = UploadBatch(
        file_name="历史批次.xlsx",
        file_hash="legacy-batch",
        file_size=1024,
        uploader="tester",
        template_version="fixed-template-v1",
        status=BatchStatus.COMPLETED,
        total_rows=2,
        inserted_rows=2,
        exact_duplicate_rows=0,
        suspected_duplicate_rows=0,
        failed_rows=0,
    )
    session.add(legacy_batch)
    session.flush()

    common_fields = {
        "recommender_name": "王五",
        "recommender_org_title": "办公室主任",
        "candidate_name": "赵六",
        "candidate_org_title": "市场部经理",
        "prof_quant": "8",
        "comp_quant": "",
        "innov_quant": "",
        "manage_quant": "",
        "title_quant": "",
        "exp_quant": "",
    }
    first_data = {
        **common_fields,
        "sequence_number": "1",
        "reserve_category": "四级正职",
    }
    second_data = {
        **common_fields,
        "sequence_number": "2",
        "reserve_category": "四级副职",
    }

    first_record = RecommendationRecord(
        batch_id=legacy_batch.id,
        row_number=4,
        sequence_number="1",
        recommender_name=first_data["recommender_name"],
        recommender_org_title=first_data["recommender_org_title"],
        reserve_category=first_data["reserve_category"],
        candidate_name=first_data["candidate_name"],
        candidate_org_title=first_data["candidate_org_title"],
        prof_quant=first_data["prof_quant"],
        exact_fingerprint=build_exact_fingerprint(first_data),
        suspected_fingerprint=first_data["candidate_name"],
        has_suspected_duplicate=False,
    )
    second_record = RecommendationRecord(
        batch_id=legacy_batch.id,
        row_number=5,
        sequence_number="2",
        recommender_name=second_data["recommender_name"],
        recommender_org_title=second_data["recommender_org_title"],
        reserve_category=second_data["reserve_category"],
        candidate_name=second_data["candidate_name"],
        candidate_org_title=second_data["candidate_org_title"],
        prof_quant=second_data["prof_quant"],
        exact_fingerprint=build_exact_fingerprint(second_data),
        suspected_fingerprint=second_data["candidate_name"],
        has_suspected_duplicate=False,
    )
    session.add_all([first_record, second_record])
    session.flush()

    first_snapshot = RecordRawSnapshot(
        batch_id=legacy_batch.id,
        recommendation_record_id=first_record.id,
        row_number=4,
        status=SnapshotStatus.INSERTED,
        raw_data=first_data,
        normalized_data=first_data,
    )
    second_snapshot = RecordRawSnapshot(
        batch_id=legacy_batch.id,
        recommendation_record_id=second_record.id,
        row_number=5,
        status=SnapshotStatus.INSERTED,
        raw_data=second_data,
        normalized_data=second_data,
    )
    session.add_all([first_snapshot, second_snapshot])
    session.commit()

    changed_batches = refresh_upload_batch_statuses(session)
    refreshed_batch = session.get(UploadBatch, legacy_batch.id)

    assert changed_batches == 1
    assert refreshed_batch is not None
    assert refreshed_batch.status == BatchStatus.COMPLETED_WITH_WARNINGS
    assert refreshed_batch.inserted_rows == 1
    assert refreshed_batch.failed_rows == 1
    snapshots = sorted(refreshed_batch.snapshots, key=lambda item: item.row_number)
    assert snapshots[1].status == SnapshotStatus.FAILED
    assert snapshots[1].failure_reason == DUPLICATE_RECOMMENDATION_PAIR_REASON
