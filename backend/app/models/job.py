"""Job postings: draft → published → closed (closed is final; only drafts can be deleted)."""
from datetime import date, datetime

from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy import JSON, CheckConstraint, Date, DateTime, ForeignKey, SmallInteger, String, Text, func
from sqlalchemy.orm import Mapped, mapped_column, relationship

from ai.lang import DEFAULT_LANGUAGE, language_check
from app.db.session import Base


class JobStatus:
    DRAFT = "draft"
    PUBLISHED = "published"
    CLOSED = "closed"


EMPLOYMENT_TYPES = ("full_time", "contract", "intern")
# Applicant scores are computed from the other fields, so only these may change after publish
EDITABLE_AFTER_PUBLISH = frozenset({"deadline", "location", "salary_note"})


class JobPosting(Base):
    __tablename__ = "job_postings"
    __table_args__ = (
        CheckConstraint("status IN ('draft', 'published', 'closed')", name="ck_job_postings_status"),
        CheckConstraint(
            "employment_type IN ('full_time', 'contract', 'intern')", name="ck_job_postings_employment_type"
        ),
        CheckConstraint("min_experience_years BETWEEN 0 AND 30", name="ck_job_postings_min_experience"),
        CheckConstraint("length(description) <= 10000", name="ck_job_postings_description_len"),
        CheckConstraint(language_check("language"), name="ck_job_postings_language"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    company_id: Mapped[int] = mapped_column(ForeignKey("companies.id", ondelete="CASCADE"), index=True)
    title: Mapped[str] = mapped_column(String(200))
    # JD text
    description: Mapped[str] = mapped_column(Text, default="", server_default="")
    employment_type: Mapped[str] = mapped_column(String(20), default="full_time", server_default="full_time")
    # None = entry level
    min_experience_years: Mapped[int | None] = mapped_column(SmallInteger)
    location: Mapped[str] = mapped_column(String(100), default="", server_default="")
    salary_note: Mapped[str] = mapped_column(String(100), default="", server_default="")
    # AI text for the company (evaluation reasons, JD analysis and draft) is made in this language (D119)
    language: Mapped[str] = mapped_column(String(2), default=DEFAULT_LANGUAGE, server_default=DEFAULT_LANGUAGE)
    deadline: Mapped[date | None] = mapped_column(Date)
    status: Mapped[str] = mapped_column(String(10), default=JobStatus.DRAFT, server_default=JobStatus.DRAFT)
    # Bumped on every criteria save, so cached rankings know to recompute weighted totals
    criteria_updated_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    published_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    closed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())

    company: Mapped["Company"] = relationship()  # noqa: F821
    criteria: Mapped[list["JobCriterion"]] = relationship(  # noqa: F821
        back_populates="job", order_by="JobCriterion.position", cascade="all, delete-orphan"
    )

class JobRequirementAnalysis(Base):
    """Versioned snapshot; never changes the actual published criteria."""
    __tablename__ = "job_requirement_analyses"
    __table_args__ = (CheckConstraint(language_check("language"), name="ck_job_requirement_analyses_language"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    job_id: Mapped[int] = mapped_column(ForeignKey("job_postings.id", ondelete="CASCADE"), index=True)
    source_sha256: Mapped[str] = mapped_column(String(64))
    schema_version: Mapped[str] = mapped_column(String(40))
    method: Mapped[str] = mapped_column(String(200))
    language: Mapped[str] = mapped_column(String(2), default=DEFAULT_LANGUAGE, server_default=DEFAULT_LANGUAGE)
    payload: Mapped[dict] = mapped_column(JSON().with_variant(JSONB(), "postgresql"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
