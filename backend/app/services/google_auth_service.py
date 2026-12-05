"""Log in and sign up with Google (docs/DECISIONS.md D107, D110).

The browser gets an ID token from Sign in with Google and sends it here. It counts only when Google signed it (RS256, keys from
Google's JWKS), for this app's client ID, from Google's issuer, unexpired, with a verified email. A Google account is linked to a user
by its `sub`; the first time, a user with the same email is linked to it."""
from dataclasses import dataclass
from functools import lru_cache

import jwt
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.errors import AppError
from app.models import User
from app.schemas.auth import GoogleRegisterIn
from app.services import auth_service

GOOGLE_JWKS_URL = "https://www.googleapis.com/oauth2/v3/certs"
GOOGLE_ISSUERS = ["accounts.google.com", "https://accounts.google.com"]


@dataclass(frozen=True)
class GoogleIdentity:
    sub: str
    email: str
    name: str


@lru_cache(maxsize=1)
def _jwks() -> jwt.PyJWKClient:
    return jwt.PyJWKClient(GOOGLE_JWKS_URL, cache_keys=True, lifespan=3600, timeout=10)


def _signing_key(token: str):
    """Google's public key for this token (replaced in tests: they never reach Google)."""
    return _jwks().get_signing_key_from_jwt(token).key


def verify(credential: str) -> GoogleIdentity:
    if not settings.GOOGLE_CLIENT_ID:
        raise AppError(404, "GOOGLE_LOGIN_DISABLED", "Sign in with Google is not available.")
    try:
        claims = jwt.decode(
            credential, _signing_key(credential), algorithms=["RS256"], audience=settings.GOOGLE_CLIENT_ID,
            issuer=GOOGLE_ISSUERS, options={"require": ["exp", "iat", "iss", "aud", "sub"]},
        )
    except jwt.PyJWKClientConnectionError as exc:
        raise AppError(503, "GOOGLE_UNAVAILABLE", "Google could not be reached. Try again in a moment.") from exc
    except jwt.PyJWTError as exc:
        raise AppError(401, "GOOGLE_TOKEN_INVALID", "The Google sign-in is not valid any more. Continue with Google again.") from exc
    email = str(claims.get("email") or "").strip().lower()
    if not email or claims.get("email_verified") is not True:
        raise AppError(403, "GOOGLE_EMAIL_UNVERIFIED", "This Google account has no verified email address.")
    return GoogleIdentity(sub=str(claims["sub"]), email=email, name=str(claims.get("name") or "").strip()[:50])


def find_user(db: Session, identity: GoogleIdentity) -> User | None:
    """The user of this Google account; the first time, the user with its (verified) email, which is then linked (D110)."""
    user = db.scalar(select(User).where(User.google_sub == identity.sub))
    if user is not None:
        return user
    user = db.scalar(select(User).where(func.lower(User.email) == identity.email))
    if user is None:
        return None
    if user.google_sub is not None:  # the email's account is linked to another Google account
        raise AppError(409, "EMAIL_TAKEN", "This email is already registered.")
    user.google_sub = identity.sub
    db.commit()
    return user


def signup_required(identity: GoogleIdentity) -> AppError:
    """No account yet: the frontend asks for the role, the name and the consents, then calls the sign-up route."""
    return AppError(
        409, "GOOGLE_SIGNUP_REQUIRED", "No account uses this Google account yet. Finish signing up.",
        email=identity.email, name=identity.name,
    )


def register(db: Session, identity: GoogleIdentity, data: GoogleRegisterIn) -> User:
    """A new account with no password, linked to the Google account; an existing one is returned as it is."""
    user = find_user(db, identity)
    if user is not None:
        return user
    return auth_service.create_user(
        db, email=identity.email, password_hash=None, google_sub=identity.sub, role=data.role,
        display_name=data.display_name, company_name=data.company_name,
    )
