"""Cached career-preparation content (skill roadmap, interview questions) per seeker × job × CV version,
and cached LLM CV reviews per CV document (docs/DECISIONS.md D25).

Cached so a reload shows the same content and the daily LLM limit can be counted (docs/DECISIONS.md D21).
`method` is "rules" or "llm:<model>"; template fallbacks after an LLM failure or over the limit are not stored.
"""
from datetime import datetime

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, String, UniqueConstraint, func
from sqlalchemy.orm import Mapped, mapped_column

from ai.lang import DEFAULT_LANGUAGE, language_check
from app.db.session import Base
from app.models.cv import JsonType


class CareerContentKind:
    ROADMAP = "roadmap"
    INTERVIEW = "interview"


class CareerContent(Base):
    __tablename__ = "career_contents"
    __table_args__ = (
        UniqueConstraint(
            "seeker_id", "job_id", "cv_profile_id", "kind", "prompt_version", "method", "language", name="uq_career_contents_key"
        ),
        CheckConstraint("kind IN ('roadmap', 'interview')", name="ck_career_contents_kind"),
        CheckConstraint(language_check("language"), name="ck_career_contents_language"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    seeker_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    job_id: Mapped[int] = mapped_column(ForeignKey("job_postings.id", ondelete="CASCADE"), index=True)
    cv_profile_id: Mapped[int] = mapped_column(ForeignKey("cv_profiles.id", ondelete="CASCADE"), index=True)
    kind: Mapped[str] = mapped_column(String(20))
    prompt_version: Mapped[str] = mapped_column(String(20))
    method: Mapped[str] = mapped_column(String(80))
    language: Mapped[str] = mapped_column(String(2), default=DEFAULT_LANGUAGE, server_default=DEFAULT_LANGUAGE)
    content: Mapped[dict] = mapped_column(JsonType)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class CvReview(Base):
    """The LLM part of a CV self-check, per CV document (D25).

    The LLM sees only `cv_documents.masked_text`, which every version of a document shares, so editing the
    profile needs no new LLM call. Rule checks that depend on the edited profile are computed on each request.
    Only LLM results are stored (`method` = "llm:<model>"); rules results and fallbacks are not.
    """

    __tablename__ = "cv_reviews"
    __table_args__ = (
        UniqueConstraint("cv_document_id", "prompt_version", "method", "language", name="uq_cv_reviews_key"),
        CheckConstraint(language_check("language"), name="ck_cv_reviews_language"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    cv_document_id: Mapped[int] = mapped_column(ForeignKey("cv_documents.id", ondelete="CASCADE"), index=True)
    # Owner of the document, for the shared daily LLM limit (CAREER_DAILY_LLM_GENERATIONS)
    seeker_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    prompt_version: Mapped[str] = mapped_column(String(20))
    method: Mapped[str] = mapped_column(String(80))
    language: Mapped[str] = mapped_column(String(2), default=DEFAULT_LANGUAGE, server_default=DEFAULT_LANGUAGE)
    content: Mapped[dict] = mapped_column(JsonType)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class CareerLlmLease(Base):
    """Short-lived lease preventing duplicate concurrent LLM calls and enforcing daily limits without holding row locks."""

    __tablename__ = "career_llm_leases"

    id: Mapped[int] = mapped_column(primary_key=True)
    seeker_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    resource_key: Mapped[str] = mapped_column(String(120), unique=True)
    lease_token: Mapped[str] = mapped_column(String(64))
    lease_until: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
