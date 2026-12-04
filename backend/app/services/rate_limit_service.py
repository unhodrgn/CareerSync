"""Database-backed fixed-window rate limiter shared across backend processes."""
from datetime import UTC, datetime, timedelta

from fastapi import Request
from sqlalchemy import insert, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.errors import AppError
from app.core.time import as_utc, utcnow
from app.models.quota import RateLimitBucket


def client_ip(request: Request) -> str:
    """Caller IP for per-IP throttling. `X-Forwarded-For` is not read here: any client can forge it.

    Behind a trusted proxy, uvicorn's `--proxy-headers` / `FORWARDED_ALLOW_IPS` rewrites `request.client`.
    """
    if request.client is not None and request.client.host:
        return request.client.host[:64]
    return "unknown"


def _window_floor(now: datetime, window_seconds: int) -> datetime:
    epoch = int(now.timestamp())
    floored = epoch - (epoch % max(1, window_seconds))
    return datetime.fromtimestamp(floored, tz=UTC)


def check(
    db: Session,
    *,
    key: str,
    limit: int,
    window_seconds: int,
) -> None:
    """Increment fixed-window counter for `key`; raise HTTP 429 RATE_LIMITED when `limit` is exceeded."""
    if not settings.RATE_LIMIT_ENABLED or limit <= 0:
        return
    now = utcnow()
    window_start = _window_floor(now, window_seconds)
    bucket_key = key[:160]

    try:
        with db.begin_nested():
            db.execute(
                insert(RateLimitBucket).values(
                    bucket_key=bucket_key,
                    window_start=window_start,
                    count=0,
                    updated_at=now,
                )
            )
    except IntegrityError:
        pass

    # populate_existing: the counter is written with plain UPDATEs, so a row already in the session is stale
    stmt = select(RateLimitBucket).where(RateLimitBucket.bucket_key == bucket_key).execution_options(populate_existing=True)
    if db.get_bind().dialect.name == "postgresql":
        stmt = stmt.with_for_update()
    bucket = db.scalars(stmt).one()
    stored_start = as_utc(bucket.window_start)
    if stored_start is None or stored_start < window_start:
        db.execute(
            update(RateLimitBucket)
            .where(RateLimitBucket.bucket_key == bucket_key)
            .values(window_start=window_start, count=1, updated_at=now)
            .execution_options(synchronize_session=False)
        )
        db.commit()
        return

    if bucket.count >= limit:
        reset_at = stored_start + timedelta(seconds=max(1, window_seconds))
        retry_after = max(1, int((reset_at - now).total_seconds()) + 1)
        db.rollback()
        raise AppError(
            429,
            "RATE_LIMITED",
            "Too many requests. Please try again later.",
            retry_after=retry_after,
        )

    db.execute(
        update(RateLimitBucket)
        .where(RateLimitBucket.bucket_key == bucket_key)
        .values(count=RateLimitBucket.count + 1, updated_at=now)
        .execution_options(synchronize_session=False)
    )
    db.commit()
