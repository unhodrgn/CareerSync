"""Current user, account settings, consent and saved jobs."""
from fastapi import APIRouter, Request, Response, status

from app.core.deps import CurrentUser, DbSession
from app.core.params import Int32Path
from app.schemas.auth import AccountDeleteIn, AccountUpdateIn, ConsentIn, PasswordChangeIn, SavedJobsOut, UserOut
from app.core.config import settings
from app.core.cookies import ACCESS_COOKIE, clear_session_cookies, set_session_cookies
from app.services import account_service, auth_service, consent_service, rate_limit_service, saved_job_service, session_service

router = APIRouter(prefix="/users", tags=["users"])


@router.get("/me", response_model=UserOut, summary="Get the current user (consent_required: show the consent screen)")
def me(user: CurrentUser):
    return user


@router.patch("/me", response_model=UserOut, summary="Update current user's display name, avatar or UI language")
def update_me(body: AccountUpdateIn, db: DbSession, user: CurrentUser):
    return auth_service.update_account(db, user, body)


@router.post(
    "/me/password", status_code=status.HTTP_204_NO_CONTENT,
    summary="Change current user's password; every other session and every bearer token ends (D109)",
)
def change_password(body: PasswordChangeIn, db: DbSession, user: CurrentUser, request: Request, response: Response):
    rate_limit_service.check(
        db, key=f"auth:password:{user.id}", limit=settings.PASSWORD_CHANGE_RATE_LIMIT, window_seconds=900
    )
    auth_service.change_password(db, user, body)
    session_service.revoke_all(db, user)
    if ACCESS_COOKIE in request.cookies:  # this browser stays signed in with a new session; its old one ended with the rest
        set_session_cookies(response, *session_service.issue(db, user))


@router.delete(
    "/me", status_code=status.HTTP_204_NO_CONTENT,
    summary="Delete the current account and its data; the last member of a company takes the company with it (D122)",
)
def delete_account(body: AccountDeleteIn, db: DbSession, user: CurrentUser, response: Response):
    account_service.delete_account(db, user, body.confirm_email)
    clear_session_cookies(response)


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


@router.get("/me/saved-jobs", response_model=SavedJobsOut, summary="Ids of the seeker's saved jobs, newest first (D108)")
def saved_jobs(db: DbSession, user: CurrentUser):
    return SavedJobsOut(job_ids=saved_job_service.job_ids(db, user))


@router.put("/me/saved-jobs/{job_id}", status_code=status.HTTP_204_NO_CONTENT, summary="Save a job the seeker can see (idempotent)")
def save_job(job_id: Int32Path, db: DbSession, user: CurrentUser):
    saved_job_service.save(db, user, job_id)


@router.delete("/me/saved-jobs/{job_id}", status_code=status.HTTP_204_NO_CONTENT, summary="Remove a saved job (idempotent)")
def unsave_job(job_id: Int32Path, db: DbSession, user: CurrentUser):
    saved_job_service.remove(db, user, job_id)
