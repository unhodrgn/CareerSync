import re
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, computed_field, field_validator, model_validator

from ai.lang import Language
from app.core.config import settings

_EMAIL = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


def _clean_email(v: str) -> str:
    v = v.strip().lower()
    if not _EMAIL.match(v):
        raise ValueError("This is not a valid email address.")
    return v


class RegisterIn(BaseModel):
    email: str = Field(max_length=255)
    password: str = Field(min_length=8, max_length=128)
    role: Literal["seeker", "company"]
    display_name: str = Field(min_length=1, max_length=50)
    company_name: str | None = Field(None, max_length=100, description="Required when role is company")
    consent_privacy: bool = Field(description="Consent to personal data processing; must be true")
    consent_ai: bool = Field(description="Acknowledges AI analysis is advisory only; must be true")

    _email = field_validator("email")(_clean_email)

    @field_validator("password")
    @classmethod
    def _password_strength(cls, v: str) -> str:
        if not (re.search(r"[A-Za-z]", v) and re.search(r"\d", v)):
            raise ValueError("The password must contain both letters and numbers.")
        return v

    @field_validator("display_name", "company_name")
    @classmethod
    def _strip(cls, v: str | None) -> str | None:
        return v.strip() if v is not None else v

    @model_validator(mode="after")
    def _rules(self) -> "RegisterIn":
        return _signup_rules(self)


def _signup_rules(data):
    """Rules every sign-up shares, with a password or with Google."""
    if not (data.consent_privacy and data.consent_ai):
        raise ValueError("You must agree to both personal data processing and the AI analysis notice to sign up.")
    if data.role == "company" and not data.company_name:
        raise ValueError("Company accounts must enter a company name.")
    if data.role == "seeker":
        data.company_name = None
    return data


class GoogleCredentialIn(BaseModel):
    credential: str = Field(min_length=1, max_length=4096, description="The ID token that Sign in with Google gave the browser")


class GoogleRegisterIn(GoogleCredentialIn):
    """Sign up with Google: the email comes from the verified ID token, and there is no password (D107)."""

    role: Literal["seeker", "company"]
    display_name: str = Field(min_length=1, max_length=50)
    company_name: str | None = Field(None, max_length=100, description="Required when role is company")
    consent_privacy: bool = Field(description="Consent to personal data processing; must be true")
    consent_ai: bool = Field(description="Acknowledges AI analysis is advisory only; must be true")

    _strip = field_validator("display_name", "company_name")(RegisterIn._strip.__func__)

    @model_validator(mode="after")
    def _rules(self) -> "GoogleRegisterIn":
        return _signup_rules(self)


class AuthProvidersOut(BaseModel):
    google_client_id: str | None = Field(description="Set when Sign in with Google is on (D107); the client ID is public")


class LoginIn(BaseModel):
    email: str = Field(max_length=255)
    password: str = Field(max_length=128)

    @field_validator("email")
    @classmethod
    def _lower(cls, v: str) -> str:
        return v.strip().lower()


class TokenOut(BaseModel):
    access_token: str
    token_type: Literal["bearer"] = "bearer"
    expires_in: int = Field(description="Seconds until the token expires")


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    email: str
    role: Literal["seeker", "company"]
    display_name: str
    avatar_data_url: str | None = None
    company_id: int | None
    locale: Language = Field(description="The language the user last chose in the UI; AI text for a seeker follows it (D119)")
    consent_version: str | None
    created_at: datetime
    consent_ai_at: datetime | None = Field(None, exclude=True)
    password_hash: str | None = Field(None, exclude=True)

    @computed_field
    @property
    def google_only(self) -> bool:
        """True for an account made with Google that has no password, so there is none to change (D107)."""
        return self.password_hash is None

    @computed_field
    @property
    def current_consent_version(self) -> str:
        """The consent text version the server asks for now (CONSENT_VERSION)."""
        return settings.CONSENT_VERSION

    @computed_field
    @property
    def consent_required(self) -> bool:
        """True when the user must (re-)consent: AI consent withdrawn or given to an older version."""
        return self.consent_ai_at is None or self.consent_version != settings.CONSENT_VERSION


_ALLOWED_AVATAR_PREFIXES = (
    "data:image/png;base64,",
    "data:image/jpeg;base64,",
    "data:image/webp;base64,",
)


class AccountUpdateIn(BaseModel):
    display_name: str | None = Field(default=None, min_length=1, max_length=50)
    avatar_data_url: str | None = Field(default=None, max_length=350_000)
    locale: Language | None = Field(default=None, description="The UI language the user chose (D119)")

    @field_validator("display_name")
    @classmethod
    def _clean_name(cls, v: str | None) -> str | None:
        if v is None:
            return None
        v = v.strip()
        if not v:
            raise ValueError("Display name cannot be empty.")
        return v

    @field_validator("avatar_data_url")
    @classmethod
    def _clean_avatar(cls, v: str | None) -> str | None:
        if v is None or v == "":
            return None
        if not v.startswith(_ALLOWED_AVATAR_PREFIXES):
            raise ValueError("Avatar must be a PNG, JPEG, or WebP image.")
        return v


class AccountDeleteIn(BaseModel):
    confirm_email: str = Field(min_length=1, max_length=255, description="The account's email, typed again to confirm")


class PasswordChangeIn(BaseModel):
    current_password: str = Field(min_length=1, max_length=128)
    new_password: str = Field(min_length=8, max_length=128)

    @field_validator("new_password")
    @classmethod
    def _password_strength(cls, v: str) -> str:
        if not (re.search(r"[A-Za-z]", v) and re.search(r"\d", v)):
            raise ValueError("The password must contain both letters and numbers.")
        return v


class ConsentIn(BaseModel):
    version: str = Field(max_length=20, description="Version of the consent text shown to the user; must be the current one")
    consent_privacy: bool
    consent_ai: bool

    @model_validator(mode="after")
    def _both(self) -> "ConsentIn":
        if not (self.consent_privacy and self.consent_ai):
            raise ValueError("You must agree to both personal data processing and the AI analysis notice.")
        return self


class SavedJobsOut(BaseModel):
    """Ids of the seeker's saved jobs, newest first (D108)."""

    job_ids: list[int]
