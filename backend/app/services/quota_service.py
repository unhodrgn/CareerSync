"""Database-backed daily quotas shared across workers and API replicas."""
from datetime import date

from sqlalchemy import delete, insert, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.time import kst_today, utcnow
from app.models.quota import DailyQuota


def take_slot(
    db: Session,
    *,
    scope_type: str,
    scope_id: int,
    kind: str,
    limit: int,
    day: date | None = None,
) -> bool:
    """Atomically reserve one quota slot for `(scope_type, scope_id, day, kind)` (KST day).

    Commits immediately so the consumed slot persists even if a subsequent external LLM call fails.
    """
    if limit <= 0:
        return False
    target_day = day or kst_today()
    now = utcnow()
    try:
        with db.begin_nested():
            db.execute(
                insert(DailyQuota).values(
                    scope_type=scope_type,
                    scope_id=scope_id,
                    kst_day=target_day,
                    kind=kind,
                    used=0,
                    quota_limit=limit,
                    updated_at=now,
                )
            )
    except IntegrityError:
        pass
    result = db.execute(
        update(DailyQuota)
        .where(
            DailyQuota.scope_type == scope_type,
            DailyQuota.scope_id == scope_id,
            DailyQuota.kst_day == target_day,
            DailyQuota.kind == kind,
            DailyQuota.used < limit,
        )
        .values(used=DailyQuota.used + 1, quota_limit=limit, updated_at=now)
        .execution_options(synchronize_session=False)
    )
    db.commit()
    return result.rowcount == 1


def reset_counts(db: Session | None = None, *, kinds: tuple[str, ...] | None = None) -> None:
    """Clear stored daily quota rows (primarily for test isolation)."""
    if db is None:
        return
    stmt = delete(DailyQuota)
    if kinds:
        stmt = stmt.where(DailyQuota.kind.in_(kinds))
    db.execute(stmt)
    db.commit()
