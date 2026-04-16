from __future__ import annotations

from datetime import datetime
from enum import Enum

from sqlalchemy import JSON, DateTime, Enum as SqlEnum, ForeignKey, Integer, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base


class SnapshotStatus(str, Enum):
    INSERTED = "inserted"
    INSERTED_WITH_WARNING = "inserted_with_warning"
    EXACT_DUPLICATE = "exact_duplicate"
    FAILED = "failed"


class RecordRawSnapshot(Base):
    __tablename__ = "record_raw_snapshot"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    batch_id: Mapped[int] = mapped_column(ForeignKey("upload_batch.id"), index=True)
    recommendation_record_id: Mapped[int | None] = mapped_column(ForeignKey("recommendation_record.id"), nullable=True)
    row_number: Mapped[int] = mapped_column(Integer)
    status: Mapped[SnapshotStatus] = mapped_column(SqlEnum(SnapshotStatus))
    raw_data: Mapped[dict] = mapped_column(JSON)
    normalized_data: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    failure_reason: Mapped[str | None] = mapped_column(Text, nullable=True)
    exact_duplicate_record_id: Mapped[int | None] = mapped_column(ForeignKey("recommendation_record.id"), nullable=True)
    suspected_match_ids: Mapped[list[int] | None] = mapped_column(JSON, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)

    batch: Mapped["UploadBatch"] = relationship(back_populates="snapshots")
    record: Mapped["RecommendationRecord | None"] = relationship(
        back_populates="snapshot",
        foreign_keys=[recommendation_record_id],
    )
