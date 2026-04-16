from __future__ import annotations

from datetime import datetime

from sqlalchemy import DateTime, Integer, JSON, String
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class CandidateSameNameConfirmation(Base):
    __tablename__ = "candidate_same_name_confirmation"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    candidate_name: Mapped[str] = mapped_column(String(100), unique=True, index=True)
    org_titles_signature: Mapped[str] = mapped_column(String(1000), index=True)
    org_titles: Mapped[list[str]] = mapped_column(JSON)
    confirmed_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
