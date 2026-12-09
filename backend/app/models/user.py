"""Users and companies. 1 recruiter account = 1 company (PROJECT_DOCUMENTATION.md §1)."""
from datetime import datetime

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, Index, Integer, String, Text, UniqueConstraint, func, text
from sqlalchemy.orm import Mapped, mapped_column

from ai.lang import DEFAULT_LANGUAGE, language_check
from app.db.session import Base


class Company(Base):
    __tablename__ = "companies"
    __table_args__ = (
        CheckConstraint("length(intro) <= 1000", name="ck_companies_intro_len"),
        CheckConstraint("length(talent_profile) <= 1000", name="ck_companies_talent_profile_len"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(100))
    intro: Mapped[str] = mapped_column(Text, default="", server_default="")
    # Talent profile: later given to scoring as company context
    talent_profile: Mapped[str] = mapped_column(Text, default="", server_default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())


class User(Base):
    __tablename__ = "users"
    __table_args__ = (
        CheckConstraint("role IN ('seeker', 'company')", name="ck_users_role"),
        CheckConstraint("role <> 'company' OR company_id IS NOT NULL", name="ck_users_company_has_company"),
        Index("uq_users_email_lower", text("lower(email)"), unique=True),
        UniqueConstraint("google_sub", name="uq_users_google_sub"),
        CheckConstraint(language_check("locale"), name="ck_users_locale"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    email: Mapped[str] = mapped_column(String(255))
    # None for an account made with Google that never set a password (D107)
    password_hash: Mapped[str | None] = mapped_column(String(255))
    # The Google account (`sub` of its ID token) linked to this user, if any
    google_sub: Mapped[str | None] = mapped_column(String(255))
    # Shown to recruiters on applications; never sent to the LLM
    display_name: Mapped[str] = mapped_column(String(50), default="", server_default="")
    # Optional user profile avatar (resized data URL); never sent to the LLM
    avatar_data_url: Mapped[str | None] = mapped_column(Text, nullable=True)
    role: Mapped[str] = mapped_column(String(10))
    # The language the user last chose in the UI; AI text for a seeker follows it (D119)
    locale: Mapped[str] = mapped_column(String(2), default=DEFAULT_LANGUAGE, server_default=DEFAULT_LANGUAGE)
    company_id: Mapped[int | None] = mapped_column(ForeignKey("companies.id", ondelete="CASCADE"))
    # Consent to personal data processing and to advisory AI analysis (개인정보 보호법 제37조의2, Personal Information Protection Act, Art. 37-2)
    consent_privacy_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    consent_ai_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    consent_version: Mapped[str | None] = mapped_column(String(20))
    # Raised on a password change or "log out everywhere": every access and refresh token made before stops working (D109)
    token_version: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class RefreshToken(Base):
    """One browser session (D109). Only the SHA-256 of the token is stored; each refresh replaces the token, and a replaced
    token that comes back means it was copied, so every session of the user ends."""

    __tablename__ = "refresh_tokens"
    __table_args__ = (UniqueConstraint("token_hash", name="uq_refresh_tokens_token_hash"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    token_hash: Mapped[str] = mapped_column(String(64))
    # The user's token_version when issued; a newer version on the user revokes it
    token_version: Mapped[int] = mapped_column(Integer)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
