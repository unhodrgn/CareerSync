"""Current user, account settings, and consent."""
from fastapi import APIRouter, status

from app.core.deps import CurrentUser, DbSession
from app.schemas.auth import AccountUpdateIn, ConsentIn, PasswordChangeIn, UserOut
from app.core.config import settings
from app.services import auth_service, consent_service, rate_limit_service

router = APIRouter(prefix="/users", tags=["users"])


@router.get("/me", response_model=UserOut, summary="Get the current user (consent_required: show the consent screen)")
def me(user: CurrentUser):
    return user


@router.patch("/me", response_model=UserOut, summary="Update current user's display name or avatar")
def update_me(body: AccountUpdateIn, db: DbSession, user: CurrentUser):
    return auth_service.update_account(db, user, body)


@router.post("/me/password", status_code=status.HTTP_204_NO_CONTENT, summary="Change current user's password")
def change_password(body: PasswordChangeIn, db: DbSession, user: CurrentUser):
    rate_limit_service.check(
        db, key=f"auth:password:{user.id}", limit=settings.PASSWORD_CHANGE_RATE_LIMIT, window_seconds=900
    )
    auth_service.change_password(db, user, body)


@router.post("/me/consent", response_model=UserOut, summary="Consent (again) to the current consent text version")
def consent(body: ConsentIn, db: DbSession, user: CurrentUser):
    return consent_service.consent(db, user, body)


@router.delete(
    "/me/consent/ai",
    response_model=UserOut,
    summary="Withdraw AI-analysis consent (seeker): no new CV analysis, apply, recommendation or re-scoring",
)
def withdraw_ai_consent(db: DbSession, user: CurrentUser):
    return consent_service.withdraw_ai(db, user)
