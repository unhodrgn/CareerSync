"""Log in and sign up with Google (docs/DECISIONS.md D107, D110). ID tokens are signed here with a local RSA key: no test reaches Google."""
import time

import jwt
import pytest
from cryptography.hazmat.primitives.asymmetric import rsa
from sqlalchemy import select

from app.core.config import settings
from app.models import Company, User
from app.services import google_auth_service

from .conftest import PASSWORD

CLIENT_ID = "test-client.apps.googleusercontent.com"
KEY = rsa.generate_private_key(public_exponent=65537, key_size=2048)
OTHER_KEY = rsa.generate_private_key(public_exponent=65537, key_size=2048)
SIGNUP = {"role": "seeker", "display_name": "Kim", "consent_privacy": True, "consent_ai": True}


@pytest.fixture(autouse=True)
def google(monkeypatch):
    monkeypatch.setattr(settings, "GOOGLE_CLIENT_ID", CLIENT_ID)
    monkeypatch.setattr(google_auth_service, "_signing_key", lambda token: KEY.public_key())


def id_token(key=KEY, **claims) -> str:
    now = int(time.time())
    body = {"iss": "https://accounts.google.com", "aud": CLIENT_ID, "sub": "g-123", "email": "Kim@Gmail.test",
            "email_verified": True, "name": "Kim Google", "iat": now, "exp": now + 600, **claims}
    return jwt.encode({k: v for k, v in body.items() if v is not None}, key, algorithm="RS256")


def test_providers_say_whether_google_is_on(client, monkeypatch):
    assert client.get("/api/auth/providers").json() == {"google_client_id": CLIENT_ID}
    monkeypatch.setattr(settings, "GOOGLE_CLIENT_ID", "")
    assert client.get("/api/auth/providers").json() == {"google_client_id": None}
    r = client.post("/api/auth/google", json={"credential": id_token()})
    assert r.status_code == 404 and r.json()["code"] == "GOOGLE_LOGIN_DISABLED"


def test_a_new_google_account_signs_up_then_logs_in(client, db):
    r = client.post("/api/auth/google", json={"credential": id_token()})
    assert r.status_code == 409
    assert r.json() | {"message": ""} == {"code": "GOOGLE_SIGNUP_REQUIRED", "message": "", "email": "kim@gmail.test", "name": "Kim Google"}

    r = client.post("/api/auth/google/register", json={"credential": id_token(), **SIGNUP})
    assert r.status_code == 200 and r.json()["access_token"]
    me = client.get("/api/users/me", headers={"Authorization": f"Bearer {r.json()['access_token']}"}).json()
    assert me["email"] == "kim@gmail.test" and me["role"] == "seeker" and me["google_only"] is True
    assert me["consent_required"] is False
    user = db.scalar(select(User).where(User.email == "kim@gmail.test"))
    assert user.google_sub == "g-123" and user.password_hash is None

    # Later: Google logs in; a password never does (there is none), and changing one is refused
    assert client.post("/api/auth/google", json={"credential": id_token()}).status_code == 200
    assert client.post("/api/auth/login", json={"email": "kim@gmail.test", "password": "anything1"}).status_code == 401
    # Signing up again with the same Google account just logs in
    assert client.post("/api/auth/google/register", json={"credential": id_token(), **SIGNUP}).status_code == 200
    assert db.scalar(select(User.id).where(User.email == "kim@gmail.test")) == user.id


def test_a_company_signs_up_with_google(client, db):
    body = {**SIGNUP, "role": "company", "company_name": "Acme"}
    assert client.post("/api/auth/google/register", json={"credential": id_token(), **body}).status_code == 200
    user = db.scalar(select(User).where(User.email == "kim@gmail.test"))
    assert user.role == "company" and db.get(Company, user.company_id).name == "Acme"
    r = client.post("/api/auth/google/register", json={"credential": id_token(), **body, "company_name": None})
    assert r.status_code == 422


def test_an_existing_account_with_the_same_verified_email_is_linked(client, db, world):
    r = client.post("/api/auth/google", json={"credential": id_token(email="me@seeker.test")})
    assert r.status_code == 200
    user = db.scalar(select(User).where(User.email == "me@seeker.test"))
    assert user.google_sub == "g-123"
    assert client.post("/api/auth/login", json={"email": "me@seeker.test", "password": PASSWORD}).status_code == 200  # still works
    # Another Google account with that email is refused: the account is linked already
    r = client.post("/api/auth/google", json={"credential": id_token(email="me@seeker.test", sub="g-999")})
    assert r.status_code == 409 and r.json()["code"] == "EMAIL_TAKEN"


@pytest.mark.parametrize(
    "token, code",
    [
        (lambda: id_token(key=OTHER_KEY), "GOOGLE_TOKEN_INVALID"),
        (lambda: id_token(aud="someone-else"), "GOOGLE_TOKEN_INVALID"),
        (lambda: id_token(iss="https://evil.test"), "GOOGLE_TOKEN_INVALID"),
        (lambda: id_token(exp=int(time.time()) - 60), "GOOGLE_TOKEN_INVALID"),
        (lambda: id_token(sub=None), "GOOGLE_TOKEN_INVALID"),
        (lambda: jwt.encode({"sub": "g-1", "aud": CLIENT_ID}, "s" * 32, algorithm="HS256"), "GOOGLE_TOKEN_INVALID"),
        (lambda: "not-a-token", "GOOGLE_TOKEN_INVALID"),
        (lambda: id_token(email_verified=False), "GOOGLE_EMAIL_UNVERIFIED"),
        (lambda: id_token(email=None), "GOOGLE_EMAIL_UNVERIFIED"),
    ],
    ids=["other-key", "audience", "issuer", "expired", "no-sub", "hs256", "garbage", "unverified", "no-email"],
)
def test_a_token_google_did_not_issue_for_this_app_is_refused(client, db, token, code):
    for path, extra in (("/api/auth/google", {}), ("/api/auth/google/register", SIGNUP)):
        r = client.post(path, json={"credential": token(), **extra})
        assert r.json()["code"] == code, path
    assert db.scalar(select(User.id)) is None


def test_an_unreachable_google_is_a_503(client, monkeypatch):
    def down(token):
        raise jwt.PyJWKClientConnectionError("down")
    monkeypatch.setattr(google_auth_service, "_signing_key", down)
    r = client.post("/api/auth/google", json={"credential": id_token()})
    assert r.status_code == 503 and r.json()["code"] == "GOOGLE_UNAVAILABLE"
