"""Shared UTC and Korea Standard Time (KST, UTC+9) helpers for backend services and routers."""
from datetime import UTC, date, datetime, timedelta, timezone

KST = timezone(timedelta(hours=9))  # Korea Standard Time has no daylight saving


def utcnow() -> datetime:
    """Current timezone-aware UTC timestamp."""
    return datetime.now(UTC)


def as_utc(dt: datetime | None) -> datetime | None:
    """Normalize SQLite-naive or offset-aware datetimes to timezone-aware UTC."""
    if dt is None:
        return None
    if dt.tzinfo is None:
        return dt.replace(tzinfo=UTC)
    return dt.astimezone(UTC)


def kst_now() -> datetime:
    """Current timezone-aware KST timestamp."""
    return datetime.now(KST)


def kst_today() -> date:
    """Current calendar date in KST."""
    return kst_now().date()


def kst_ym() -> str:
    """Current YYYY-MM year-month string in KST."""
    return kst_today().strftime("%Y-%m")


def kst_day_start_utc(day: date | None = None) -> datetime:
    """Midnight KST for `day` (defaults to today in KST), converted to UTC."""
    target = day or kst_today()
    return datetime(target.year, target.month, target.day, tzinfo=KST).astimezone(UTC)
