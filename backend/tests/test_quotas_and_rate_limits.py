"""DB-backed daily quotas and fixed-window rate limits (Stage 2A)."""
from datetime import UTC, datetime

import pytest
from sqlalchemy import select

from app.core.config import settings
from app.core.errors import AppError
from app.models.quota import RateLimitBucket
from app.services import quota_service, rate_limit_service
from ai.tests.helpers import SAMPLE_CV, make_pdf


@pytest.fixture()
def frozen_clock(monkeypatch):
    """Requests that straddle a real window boundary would reset the counter mid-test."""
    monkeypatch.setattr(rate_limit_service, "utcnow", lambda: datetime(2030, 1, 1, 0, 1, tzinfo=UTC))


def test_quota_take_slot_is_bounded_per_scope_and_kind(db):
    take = lambda sid, kind: quota_service.take_slot(db, scope_type="company", scope_id=sid, kind=kind, limit=2)  # noqa: E731
    assert [take(1, "a") for _ in range(3)] == [True, True, False]
    assert take(2, "a") is True and take(1, "b") is True
    quota_service.reset_counts(db)
    assert take(1, "a") is True


def test_cv_daily_upload_limit(client, world, monkeypatch):
    monkeypatch.setattr(settings, "CV_DAILY_UPLOADS", 1)
    files = {"file": ("cv.pdf", make_pdf(SAMPLE_CV), "application/pdf")}
    assert client.post("/api/cv", headers=world["seeker"], files=files).status_code == 201
    r = client.post("/api/cv", headers=world["seeker"], files={"file": ("cv.pdf", make_pdf(SAMPLE_CV), "application/pdf")})
    assert r.status_code == 429 and r.json()["code"] == "CV_DAILY_LIMIT"


def test_login_is_rate_limited_with_retry_after(client, world, monkeypatch, frozen_clock):
    monkeypatch.setattr(settings, "AUTH_LOGIN_RATE_LIMIT", 2)
    body = {"email": "hr@acme.test", "password": "wrong-password"}
    codes = [client.post("/api/auth/login", json=body).status_code for _ in range(3)]
    assert codes[-1] == 429 and 429 not in codes[:2]
    last = client.post("/api/auth/login", json=body)
    assert last.json()["code"] == "RATE_LIMITED" and int(last.headers["Retry-After"]) >= 1


def test_rate_limit_counts_from_the_database_not_a_row_cached_in_the_session(db, frozen_clock):
    hit = lambda: rate_limit_service.check(db, key="k", limit=2, window_seconds=60)  # noqa: E731
    hit()
    cached = db.scalars(select(RateLimitBucket)).one()  # keeps the row in the identity map
    hit()
    with pytest.raises(AppError):
        hit()
    assert cached.count == 2


def test_rate_limit_can_be_disabled(db, monkeypatch):
    monkeypatch.setattr(settings, "RATE_LIMIT_ENABLED", False)
    for _ in range(5):
        rate_limit_service.check(db, key="k", limit=1, window_seconds=60)


def test_rate_limit_ignores_a_forged_forwarded_for_header(client, world, monkeypatch, frozen_clock):
    monkeypatch.setattr(settings, "AUTH_LOGIN_RATE_LIMIT", 2)
    body = {"email": "hr@acme.test", "password": "wrong-password"}
    codes = [
        client.post("/api/auth/login", json=body, headers={"X-Forwarded-For": f"203.0.113.{i}"}).status_code
        for i in range(3)
    ]
    assert codes[-1] == 429
