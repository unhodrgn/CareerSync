"""The browser session's cookies (docs/DECISIONS.md D109).

- `cs_access`: the access token (JWT), HttpOnly, sent with every /api request. It lives as long as the refresh token, so an expired
  access token still arrives and gets a 401 that the frontend answers with a refresh, instead of the user silently looking like a guest.
- `cs_refresh`: the refresh token, HttpOnly, sent only to /api/auth.
- `cs_session`: a marker the frontend can read (not HttpOnly, no secret) to know a session may exist before it calls /users/me.

All are SameSite=Strict and, unless COOKIE_SECURE=false, Secure.
"""
from fastapi import Response

from app.core.config import settings

ACCESS_COOKIE = "cs_access"
REFRESH_COOKIE = "cs_refresh"
SESSION_MARKER = "cs_session"
_PATHS = {ACCESS_COOKIE: "/api", REFRESH_COOKIE: "/api/auth", SESSION_MARKER: "/"}


def set_session_cookies(response: Response, access_token: str, refresh_token: str) -> None:
    max_age = settings.REFRESH_TOKEN_DAYS * 86400
    for name, value in ((ACCESS_COOKIE, access_token), (REFRESH_COOKIE, refresh_token), (SESSION_MARKER, "1")):
        response.set_cookie(
            name, value, max_age=max_age, path=_PATHS[name], secure=settings.COOKIE_SECURE,
            httponly=name != SESSION_MARKER, samesite="strict",
        )


def clear_session_cookies(response: Response) -> None:
    for name, path in _PATHS.items():
        response.delete_cookie(name, path=path, secure=settings.COOKIE_SECURE, httponly=name != SESSION_MARKER, samesite="strict")
