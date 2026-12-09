"""Registration and login."""
from datetime import UTC, datetime

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.errors import AppError
from app.core.security import hash_password, verify_password
from app.models import Company, User
from app.schemas.auth import AccountUpdateIn, PasswordChangeIn, RegisterIn


def register(db: Session, data: RegisterIn) -> User:
    return create_user(
        db, email=data.email, password_hash=hash_password(data.password), google_sub=None, role=data.role,
        display_name=data.display_name, company_name=data.company_name,
    )


def create_user(
    db: Session, *, email: str, password_hash: str | None, google_sub: str | None, role: str, display_name: str,
    company_name: str | None,
) -> User:
    """Create the user, consented to the current text, and for a company account its company, in one transaction."""
    if db.scalar(select(User.id).where(func.lower(User.email) == email)) is not None:
        raise AppError(409, "EMAIL_TAKEN", "This email is already registered.")
    now = datetime.now(UTC)
    company = None
    if role == "company":
        company = Company(name=company_name)
        db.add(company)
        db.flush()
    user = User(
        email=email,
        password_hash=password_hash,
        google_sub=google_sub,
        display_name=display_name,
        role=role,
        company_id=company.id if company else None,
        consent_privacy_at=now,
        consent_ai_at=now,
        consent_version=settings.CONSENT_VERSION,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    return user


def authenticate(db: Session, email: str, password: str) -> User:
    """The user for these credentials. Unknown email and wrong password give the same error."""
    user = db.scalar(select(User).where(func.lower(User.email) == email))
    if not verify_password(password, user.password_hash if user else None):
        raise AppError(401, "INVALID_CREDENTIALS", "The email or password is incorrect.")
    return user


def update_account(db: Session, user: User, data: AccountUpdateIn) -> User:
    """Update the current user's display name, avatar and/or UI language."""
    if "display_name" in data.model_fields_set and data.display_name is not None:
        user.display_name = data.display_name
    if "avatar_data_url" in data.model_fields_set:
        user.avatar_data_url = data.avatar_data_url
    if data.locale is not None:
        user.locale = data.locale
    db.add(user)
    db.commit()
    db.refresh(user)
    return user


def change_password(db: Session, user: User, data: PasswordChangeIn) -> None:
    """Change the current user's password after verifying the current password."""
    if not verify_password(data.current_password, user.password_hash):
        raise AppError(400, "INVALID_PASSWORD", "The current password is incorrect.")
    if data.new_password == data.current_password:
        raise AppError(400, "PASSWORD_UNCHANGED", "The new password must differ from the current password.")
    user.password_hash = hash_password(data.new_password)
    db.add(user)
    db.commit()
