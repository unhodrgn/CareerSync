"""Shared FastAPI dependencies."""
from typing import Annotated
from urllib.parse import urlsplit

from fastapi import Depends, HTTPException, Request, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.cookies import ACCESS_COOKIE
from app.core.errors import AppError
from app.core.security import decode_access_claims
from app.db.session import get_db
from app.models import User

DbSession = Annotated[Session, Depends(get_db)]
_bearer = HTTPBearer(auto_error=False)
_SAFE_METHODS = {"GET", "HEAD", "OPTIONS"}


def check_origin(request: Request, *, required: bool) -> None:
    """CSRF guard for cookie sessions (D109): a write that a cookie authenticates must come from the frontend's own origin.
    Browsers send Origin on every POST, PUT, PATCH and DELETE; `required=False` lets clients without one (curl, scripts) through."""
    origin = request.headers.get("origin")
    if origin is None and (referer := request.headers.get("referer")):
        parts = urlsplit(referer)
        origin = f"{parts.scheme}://{parts.netloc}"
    if origin is None and not required:
        return
    if (origin or "").rstrip("/") not in (*settings.APP_ORIGINS, *settings.CORS_ALLOW_ORIGINS):
        raise AppError(403, "ORIGIN_NOT_ALLOWED", "This request did not come from the CareerSync site.")


def get_current_user(
    request: Request, db: DbSession, credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(_bearer)]
) -> User:
    """The user of a Bearer token (API clients) or of the session cookie (the browser). A token made before the user's last
    password change or "log out everywhere" no longer counts (token_version)."""
    token = credentials.credentials if credentials else request.cookies.get(ACCESS_COOKIE)
    claims = decode_access_claims(token) if token else None
    user = db.get(User, claims[0]) if claims else None
    if user is None or claims[1] != user.token_version:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Authentication required.", headers={"WWW-Authenticate": "Bearer"})
    if credentials is None and request.method not in _SAFE_METHODS:
        check_origin(request, required=True)
    return user


def get_optional_user(
    request: Request, db: DbSession, credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(_bearer)]
) -> User | None:
    """None for a guest (no Bearer token, no session cookie); a token that is sent must be valid (401 otherwise)."""
    if credentials is None and ACCESS_COOKIE not in request.cookies:
        return None
    return get_current_user(request, db, credentials)


def get_company_user(user: Annotated[User, Depends(get_current_user)]) -> User:
    if user.role != "company":
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Available to company accounts only.")
    return user


CurrentUser = Annotated[User, Depends(get_current_user)]
OptionalUser = Annotated[User | None, Depends(get_optional_user)]
CompanyUser = Annotated[User, Depends(get_company_user)]
