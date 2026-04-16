from __future__ import annotations

from datetime import datetime
from enum import Enum

from sqlalchemy import DateTime, Enum as SqlEnum, ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base


class BatchStatus(str, Enum):
    PROCESSING = "processing"
    COMPLETED = "completed"
    COMPLETED_WITH_WARNINGS = "completed_with_warnings"
    FAILED = "failed"
    DUPLICATE_FILE = "duplicate_file"


class UploadBatch(Base):
    __tablename__ = "upload_batch"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    file_name: Mapped[str] = mapped_column(String(255))
    file_hash: Mapped[str] = mapped_column(String(64), index=True)
    file_size: Mapped[int] = mapped_column(Integer)
    uploader: Mapped[str | None] = mapped_column(String(100), nullable=True)
    template_version: Mapped[str] = mapped_column(String(50))
    status: Mapped[BatchStatus] = mapped_column(SqlEnum(BatchStatus), default=BatchStatus.PROCESSING)
    duplicate_of_batch_id: Mapped[int | None] = mapped_column(ForeignKey("upload_batch.id"), nullable=True)
    total_rows: Mapped[int] = mapped_column(Integer, default=0)
    inserted_rows: Mapped[int] = mapped_column(Integer, default=0)
    exact_duplicate_rows: Mapped[int] = mapped_column(Integer, default=0)
    suspected_duplicate_rows: Mapped[int] = mapped_column(Integer, default=0)
    failed_rows: Mapped[int] = mapped_column(Integer, default=0)
    error_message: Mapped[str | None] = mapped_column(Text, nullable=True)
    uploaded_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
    completed_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)

    duplicate_of: Mapped["UploadBatch | None"] = relationship(remote_side=[id], uselist=False)
    records: Mapped[list["RecommendationRecord"]] = relationship(back_populates="batch", cascade="all, delete-orphan")
    snapshots: Mapped[list["RecordRawSnapshot"]] = relationship(back_populates="batch", cascade="all, delete-orphan")
