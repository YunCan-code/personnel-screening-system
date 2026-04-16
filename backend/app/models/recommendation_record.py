from __future__ import annotations

from datetime import datetime

from sqlalchemy import Boolean, DateTime, ForeignKey, Integer, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base


class RecommendationRecord(Base):
    __tablename__ = "recommendation_record"
    __table_args__ = (UniqueConstraint("exact_fingerprint", name="uq_recommendation_exact_fingerprint"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    batch_id: Mapped[int] = mapped_column(ForeignKey("upload_batch.id"), index=True)
    row_number: Mapped[int] = mapped_column(Integer)
    sequence_number: Mapped[str | None] = mapped_column(String(50), nullable=True)
    recommender_name: Mapped[str] = mapped_column(String(100), index=True)
    recommender_org_title: Mapped[str] = mapped_column(String(255))
    reserve_category: Mapped[str] = mapped_column(String(100), index=True)
    candidate_name: Mapped[str] = mapped_column(String(100), index=True)
    candidate_org_title: Mapped[str] = mapped_column(String(255))
    
    prof_qual: Mapped[str | None] = mapped_column(Text, nullable=True)
    prof_quant: Mapped[str | None] = mapped_column(String(50), nullable=True)
    comp_qual: Mapped[str | None] = mapped_column(Text, nullable=True)
    comp_quant: Mapped[str | None] = mapped_column(String(50), nullable=True)
    innov_qual: Mapped[str | None] = mapped_column(Text, nullable=True)
    innov_quant: Mapped[str | None] = mapped_column(String(50), nullable=True)
    manage_qual: Mapped[str | None] = mapped_column(Text, nullable=True)
    manage_quant: Mapped[str | None] = mapped_column(String(50), nullable=True)
    title_qual: Mapped[str | None] = mapped_column(Text, nullable=True)
    title_quant: Mapped[str | None] = mapped_column(String(50), nullable=True)
    exp_qual: Mapped[str | None] = mapped_column(Text, nullable=True)
    exp_quant: Mapped[str | None] = mapped_column(String(50), nullable=True)
    
    recorder_name: Mapped[str | None] = mapped_column(String(100), nullable=True)
    recorded_at: Mapped[str | None] = mapped_column(String(19), nullable=True)
    remark: Mapped[str | None] = mapped_column(Text, nullable=True)
    exact_fingerprint: Mapped[str] = mapped_column(String(512), index=True)
    suspected_fingerprint: Mapped[str] = mapped_column(String(512), index=True)
    has_suspected_duplicate: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)

    batch: Mapped["UploadBatch"] = relationship(back_populates="records")
    snapshot: Mapped["RecordRawSnapshot | None"] = relationship(
        back_populates="record",
        uselist=False,
        foreign_keys="RecordRawSnapshot.recommendation_record_id",
    )
