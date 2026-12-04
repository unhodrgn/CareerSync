"""Database-backed daily quotas and API rate-limit buckets."""
from datetime import date, datetime

from sqlalchemy import CheckConstraint, Date, DateTime, Integer, String, func
from sqlalchemy.orm import Mapped, mapped_column

from app.db.session import Base


class DailyQuota(Base):
    """Per-scope, per-KST-day usage counter shared across all backend workers and instances."""

    __tablename__ = "daily_quotas"
    __table_args__ = (
        CheckConstraint("scope_type IN ('company', 'seeker')", name="ck_daily_quotas_scope_type"),
        CheckConstraint("used >= 0 AND used <= quota_limit", name="ck_daily_quotas_bounds"),
    )

    scope_type: Mapped[str] = mapped_column(String(20), primary_key=True)
    scope_id: Mapped[int] = mapped_column(Integer, primary_key=True)
    kst_day: Mapped[date] = mapped_column(Date, primary_key=True)
    kind: Mapped[str] = mapped_column(String(40), primary_key=True)
    used: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    quota_limit: Mapped[int] = mapped_column(Integer)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )


class RateLimitBucket(Base):
    """Fixed-window request counter stored in PostgreSQL/SQLite for multi-worker rate limiting."""

    __tablename__ = "rate_limit_buckets"
    __table_args__ = (CheckConstraint("count >= 0", name="ck_rate_limit_buckets_count"),)

    bucket_key: Mapped[str] = mapped_column(String(160), primary_key=True)
    window_start: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    count: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )
