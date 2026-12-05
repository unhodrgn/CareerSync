"""Registration, login (password or Google, D107) and the browser session (docs/DECISIONS.md D109)."""
from fastapi import APIRouter, Request, Response, status
from fastapi.responses import JSONResponse

from app.core.config import settings
from app.core.cookies import REFRESH_COOKIE, clear_session_cookies, set_session_cookies
from app.core.deps import CurrentUser, DbSession, check_origin
from app.core.errors import AppError
from app.schemas.auth import AuthProvidersOut, GoogleCredentialIn, GoogleRegisterIn, LoginIn, RegisterIn, TokenOut, UserOut
from app.services import auth_service, google_auth_service, rate_limit_service, session_service

router = APIRouter(prefix="/auth", tags=["auth"])


def _token_out(response: Response, access: str, refresh: str) -> TokenOut:
    set_session_cookies(response, access, refresh)
    return TokenOut(access_token=access, expires_in=settings.JWT_EXPIRE_MINUTES * 60)


@router.post("/register", response_model=UserOut, status_code=status.HTTP_201_CREATED, summary="Register as seeker or company")
def register(body: RegisterIn, db: DbSession, request: Request):
    rate_limit_service.check(
        db, key=f"auth:register:{rate_limit_service.client_ip(request)}", limit=settings.AUTH_REGISTER_RATE_LIMIT, window_seconds=600
    )
    return auth_service.register(db, body)


@router.post(
    "/login", response_model=TokenOut,
    summary="Log in; sets the session cookies and also returns a bearer access token for API clients",
)
def login(body: LoginIn, db: DbSession, request: Request, response: Response):
    check_origin(request, required=False)
    ip = rate_limit_service.client_ip(request)
    rate_limit_service.check(
        db, key=f"auth:login:{ip}:{body.email.strip().lower()}", limit=settings.AUTH_LOGIN_RATE_LIMIT, window_seconds=300
    )
    user = auth_service.authenticate(db, body.email, body.password)
    return _token_out(response, *session_service.issue(db, user))


@router.get("/providers", response_model=AuthProvidersOut, summary="Which other ways to log in are on (Google: its public client ID)")
def providers():
    return AuthProvidersOut(google_client_id=settings.GOOGLE_CLIENT_ID or None)


@router.post(
    "/google", response_model=TokenOut,
    summary="Log in with a Google ID token; 409 GOOGLE_SIGNUP_REQUIRED when no account uses that Google account yet",
)
def google_login(body: GoogleCredentialIn, db: DbSession, request: Request, response: Response):
    check_origin(request, required=False)
    rate_limit_service.check(
        db, key=f"auth:google:{rate_limit_service.client_ip(request)}", limit=settings.AUTH_LOGIN_RATE_LIMIT, window_seconds=300
    )
    identity = google_auth_service.verify(body.credential)
    user = google_auth_service.find_user(db, identity)
    if user is None:
        raise google_auth_service.signup_required(identity)
    return _token_out(response, *session_service.issue(db, user))


@router.post("/google/register", response_model=TokenOut, summary="Sign up with a Google ID token (no password), then log in")
def google_register(body: GoogleRegisterIn, db: DbSession, request: Request, response: Response):
    check_origin(request, required=False)
    rate_limit_service.check(
        db, key=f"auth:register:{rate_limit_service.client_ip(request)}", limit=settings.AUTH_REGISTER_RATE_LIMIT, window_seconds=600
    )
    user = google_auth_service.register(db, google_auth_service.verify(body.credential), body)
    return _token_out(response, *session_service.issue(db, user))


@router.post("/refresh", response_model=TokenOut, summary="Renew the session cookies with the refresh cookie (rotates it)")
def refresh(db: DbSession, request: Request, response: Response):
    check_origin(request, required=True)
    try:
        _, access, new_refresh = session_service.rotate(db, request.cookies.get(REFRESH_COOKIE))
    except AppError as exc:
        failed = JSONResponse(status_code=exc.status_code, content={"code": exc.code, "message": exc.message})
        if exc.status_code == 401:  # a race (409) keeps the cookies: the other request has just set new ones
            clear_session_cookies(failed)
        return failed
    return _token_out(response, access, new_refresh)


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT, summary="Log out this browser")
def logout(db: DbSession, request: Request, response: Response):
    if raw := request.cookies.get(REFRESH_COOKIE):
        check_origin(request, required=True)
    session_service.revoke(db, raw)
    clear_session_cookies(response)


@router.post("/logout-all", status_code=status.HTTP_204_NO_CONTENT, summary="Log out every session of the current user")
def logout_all(db: DbSession, user: CurrentUser, response: Response):
    session_service.revoke_all(db, user)
    clear_session_cookies(response)
