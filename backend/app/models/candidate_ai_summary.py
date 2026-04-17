from __future__ import annotations

from datetime import datetime

from sqlalchemy import DateTime, Integer, JSON, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class CandidateAiSummary(Base):
    __tablename__ = "candidate_ai_summary"
    __table_args__ = (
        UniqueConstraint("candidate_name", "candidate_org_title", name="uq_candidate_ai_summary_name_org"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    candidate_name: Mapped[str] = mapped_column(String(100), index=True)
    candidate_org_title: Mapped[str] = mapped_column(String(255), index=True)
    latest_record_id: Mapped[int | None] = mapped_column(Integer, nullable=True, index=True)
    source_fingerprint: Mapped[str] = mapped_column(String(128), index=True)
    status: Mapped[str] = mapped_column(String(20), default="ready")
    summary_payload: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    generated_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
    model_name: Mapped[str | None] = mapped_column(String(120), nullable=True)
    error_message: Mapped[str | None] = mapped_column(Text, nullable=True)
