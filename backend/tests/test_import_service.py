from pathlib import Path

from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker

from app.db.base import Base
from app.services.import_service import import_excel_file, list_recommendations


SAMPLE_FILE = Path(__file__).resolve().parents[2] / "样例文档" / "新建文档.xlsx"


def _create_session() -> Session:
    engine = create_engine("sqlite+pysqlite:///:memory:", future=True)
    Base.metadata.create_all(bind=engine)
    session_factory = sessionmaker(bind=engine, future=True)
    return session_factory()


def test_import_excel_deduplicates_file_and_records():
    session = _create_session()
    content = SAMPLE_FILE.read_bytes()

    first_batch = import_excel_file(session, file_name="新建文档.xlsx", file_bytes=content, uploader="tester")
    assert first_batch.inserted_rows == 3
    assert first_batch.exact_duplicate_rows == 3

    second_batch = import_excel_file(session, file_name="新建文档.xlsx", file_bytes=content, uploader="tester")
    assert second_batch.status.value == "duplicate_file"

    records, total = list_recommendations(session, limit=20)
    assert total == 3
    assert len(records) == 3
