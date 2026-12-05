"""Browser sessions: refresh tokens with rotation, and revocation through `users.token_version` (docs/DECISIONS.md D109)."""
from datetime import timedelta

from sqlalchemy import delete, select, update
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.errors import AppError
from app.core.security import create_access_token, hash_refresh_token, new_refresh_token
from app.core.time import as_utc, utcnow
from app.models import RefreshToken, User

# A token replaced this recently is a race between two tabs refreshing at once, not a copied token: it only fails, and the
# browser, which by then holds the other tab's new cookies, retries
REUSE_GRACE_SECONDS = 30


def session_expired() -> AppError:
    return AppError(401, "SESSION_EXPIRED", "Your session has ended. Please log in again.")


def refresh_race() -> AppError:
    return AppError(409, "REFRESH_IN_PROGRESS", "The session was just renewed by another request. Try again.")


def issue(db: Session, user: User) -> tuple[str, str]:
    """A new access token and refresh token for the user; drops the user's expired refresh tokens on the way."""
    now = utcnow()
    db.execute(
        delete(RefreshToken).where(RefreshToken.user_id == user.id, RefreshToken.expires_at < now),
        execution_options={"synchronize_session": False},
    )
    raw, digest = new_refresh_token()
    db.add(RefreshToken(
        user_id=user.id, token_hash=digest, token_version=user.token_version,
        expires_at=now + timedelta(days=settings.REFRESH_TOKEN_DAYS),
    ))
    db.commit()
    return create_access_token(user.id, token_version=user.token_version), raw


def rotate(db: Session, raw: str | None) -> tuple[User, str, str]:
    """Spend a refresh token for a new pair. A spent token that comes back after the grace period ends every session of the user."""
    row = db.scalar(select(RefreshToken).where(RefreshToken.token_hash == hash_refresh_token(raw))) if raw else None
    if row is None:
        raise session_expired()
    user = db.get(User, row.user_id)
    now = utcnow()
    if row.revoked_at is not None:
        if now - as_utc(row.revoked_at) <= timedelta(seconds=REUSE_GRACE_SECONDS):
            raise refresh_race()
        user.token_version += 1
        db.commit()
        raise session_expired()
    if as_utc(row.expires_at) <= now or row.token_version != user.token_version:
        raise session_expired()
    # Only one of two concurrent refreshes with the same token wins the update
    spent = db.execute(
        update(RefreshToken).where(RefreshToken.id == row.id, RefreshToken.revoked_at.is_(None)).values(revoked_at=now)
    ).rowcount
    if not spent:
        db.rollback()
        raise refresh_race()
    access, refresh = issue(db, user)
    return user, access, refresh


def revoke(db: Session, raw: str | None) -> None:
    """Log out this browser: its refresh token stops working (the access token runs out within JWT_EXPIRE_MINUTES at most,
    and the browser drops its cookie now)."""
    if raw:  # deleted, not marked: revoked_at means "replaced by a refresh", which a replay is judged by
        db.execute(
            delete(RefreshToken).where(RefreshToken.token_hash == hash_refresh_token(raw)),
            execution_options={"synchronize_session": False},
        )
        db.commit()


def revoke_all(db: Session, user: User) -> None:
    """Every access and refresh token of the user stops working at once."""
    user.token_version += 1
    db.commit()
