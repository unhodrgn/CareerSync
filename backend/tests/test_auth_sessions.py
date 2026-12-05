"""Browser sessions (docs/DECISIONS.md D109): HttpOnly cookies, refresh with rotation, revocation and the Origin check."""
from datetime import timedelta

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select

from app.core.security import create_access_token
from app.core.time import utcnow
from app.main import app
from app.models import RefreshToken, User
from app.services import session_service

from .conftest import PASSWORD

SITE = {"Origin": "http://localhost:3000"}


@pytest.fixture
def browser(client):
    """A client over https, so the Secure cookies come back, like a browser on the frontend's origin."""
    return TestClient(app, base_url="https://testserver")


def sign_in(browser, email="me@seeker.test"):
    r = browser.post("/api/auth/login", json={"email": email, "password": PASSWORD}, headers=SITE)
    assert r.status_code == 200, r.json()
    return r


def seeker(db) -> User:
    return db.scalar(select(User).where(User.email == "me@seeker.test"))


def test_login_sets_httponly_cookies_and_still_returns_the_token(browser, world):
    r = sign_in(browser)
    assert r.json()["access_token"]
    cookies = {c.split("=", 1)[0]: c for c in r.headers.get_list("set-cookie")}
    assert set(cookies) == {"cs_access", "cs_refresh", "cs_session"}
    for name in ("cs_access", "cs_refresh"):
        assert "HttpOnly" in cookies[name] and "Secure" in cookies[name] and "SameSite=strict" in cookies[name]
    assert "HttpOnly" not in cookies["cs_session"]
    assert "Path=/api/auth" in cookies["cs_refresh"] and "Path=/api;" in cookies["cs_access"]
    # The cookie alone authenticates reads and, from the site's own origin, writes
    assert browser.get("/api/users/me").json()["email"] == "me@seeker.test"
    assert browser.patch("/api/users/me", json={"display_name": "Kim"}, headers=SITE).status_code == 200


def test_a_cookie_write_without_an_allowed_origin_is_refused(browser, world):
    sign_in(browser)
    for headers in ({}, {"Origin": "https://evil.test"}, {"Referer": "https://evil.test/page"}):
        r = browser.patch("/api/users/me", json={"display_name": "Kim"}, headers=headers)
        assert r.status_code == 403 and r.json()["code"] == "ORIGIN_NOT_ALLOWED"
    assert browser.patch("/api/users/me", json={"display_name": "Kim"}, headers={"Referer": "http://localhost:3000/me"}).status_code == 200
    # A Bearer token is not sent by a browser on its own, so it needs no Origin
    assert browser.patch("/api/users/me", json={"display_name": "Kim"}, headers=world["seeker"]).status_code == 200
    # Login from another site is refused; a client that sends no Origin (curl, scripts) still logs in
    assert browser.post("/api/auth/login", json={"email": "me@seeker.test", "password": PASSWORD}, headers={"Origin": "https://evil.test"}).status_code == 403
    assert browser.post("/api/auth/login", json={"email": "me@seeker.test", "password": PASSWORD}).status_code == 200


def test_refresh_rotates_and_a_replayed_token_ends_every_session(browser, db, world):
    sign_in(browser)
    first = browser.cookies.get("cs_refresh")
    r = browser.post("/api/auth/refresh", headers=SITE)
    assert r.status_code == 200 and r.json()["access_token"]
    assert browser.cookies.get("cs_refresh") != first
    assert browser.get("/api/users/me").status_code == 200

    # The spent token again within the grace period (two tabs refreshing at once) only fails, and keeps the cookies
    other = TestClient(app, base_url="https://testserver", cookies={"cs_refresh": first})
    r = other.post("/api/auth/refresh", headers=SITE)
    assert r.status_code == 409 and r.json()["code"] == "REFRESH_IN_PROGRESS" and not r.headers.get_list("set-cookie")
    assert browser.get("/api/users/me").status_code == 200
    # After it, the replay means the token was copied: every session of the user ends
    row = db.scalar(select(RefreshToken).where(RefreshToken.revoked_at.is_not(None)))
    row.revoked_at = utcnow() - timedelta(seconds=session_service.REUSE_GRACE_SECONDS + 1)
    db.commit()
    r = other.post("/api/auth/refresh", headers=SITE)
    assert r.status_code == 401 and r.json()["code"] == "SESSION_EXPIRED"
    assert any(c.startswith('cs_session=""') for c in r.headers.get_list("set-cookie"))
    assert browser.get("/api/users/me").status_code == 401
    assert browser.post("/api/auth/refresh", headers=SITE).status_code == 401


def test_refresh_needs_a_valid_unexpired_token_and_the_site_origin(browser, db, world):
    assert browser.post("/api/auth/refresh", headers=SITE).status_code == 401  # no cookie
    sign_in(browser)
    assert browser.post("/api/auth/refresh").status_code == 403
    for row in db.scalars(select(RefreshToken)):
        row.expires_at = utcnow() - timedelta(seconds=1)
    db.commit()
    assert browser.post("/api/auth/refresh", headers=SITE).status_code == 401


def test_logout_ends_this_browser_only(browser, world):
    sign_in(browser)
    second = TestClient(app, base_url="https://testserver")
    sign_in(second)
    refresh = browser.cookies.get("cs_refresh")
    assert browser.post("/api/auth/logout", headers=SITE).status_code == 204
    assert browser.get("/api/users/me").status_code == 401  # the cookies are gone
    replay = TestClient(app, base_url="https://testserver", cookies={"cs_refresh": refresh})
    assert replay.post("/api/auth/refresh", headers=SITE).status_code == 401
    assert second.get("/api/users/me").status_code == 200
    assert TestClient(app).post("/api/auth/logout").status_code == 204  # nothing to end is fine


def test_logout_all_and_password_change_end_every_other_session(browser, db, world):
    sign_in(browser)
    second = TestClient(app, base_url="https://testserver")
    sign_in(second)
    old_bearer = {"Authorization": f"Bearer {create_access_token(seeker(db).id, token_version=seeker(db).token_version)}"}

    r = browser.post("/api/users/me/password", json={"current_password": PASSWORD, "new_password": "newpass123"}, headers=SITE)
    assert r.status_code == 204
    assert browser.get("/api/users/me").status_code == 200  # this browser got a new session
    assert second.get("/api/users/me").status_code == 401
    assert second.post("/api/auth/refresh", headers=SITE).status_code == 401
    assert browser.get("/api/users/me", headers=old_bearer).status_code == 401

    assert browser.post("/api/auth/logout-all", headers=SITE).status_code == 204
    assert browser.get("/api/users/me").status_code == 401
    assert seeker(db).token_version == 2


def test_an_expired_access_cookie_is_a_401_not_a_guest(browser, db, world):
    """The access cookie outlives its token, so a public page answers 401 (the frontend refreshes) instead of serving a guest."""
    sign_in(browser)
    browser.cookies.set("cs_access", create_access_token(seeker(db).id, expires_minutes=-1), domain="testserver.local", path="/api")
    assert browser.get("/api/jobs").status_code == 401
    assert TestClient(app).get("/api/jobs").status_code == 200  # no cookie: a guest
