"""API test fixtures. Uses SQLite in memory by default; set TEST_DATABASE_URL to run against PostgreSQL.

The `db` fixture DROPS EVERY APPLICATION TABLE of the database before and after each test. A PostgreSQL URL is therefore accepted only
for a local database that is meant to be wiped (`db_safety.py`): a name ending in `_pgtest`, or any other name that the person running the
tests approved by typing it twice. Anything else is refused before a connection is made, and the first connection must answer with the
approved name before a single table is touched."""
from datetime import UTC, datetime

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import text
from sqlalchemy.orm import sessionmaker

from app.core.config import env_or_default, settings
from app.core.security import create_access_token, hash_password
from app.db.session import Base, get_db
from app.main import app
from app.models import Company, JobPosting, User

from .db_safety import make_test_engine, verify_identity

# The modules that check the language of a model's answer (ai/lang.py `written_in`, D119)
LANGUAGE_CHECKED = ("ai.career.cv_review", "ai.career.interview", "ai.career.roadmap", "ai.career.verification", "ai.jd.draft")


@pytest.fixture(autouse=True)
def _any_answer_language(monkeypatch):
    """The fake models of these API tests answer in Korean whatever the user's locale. The language check has its own tests in
    ai/tests (test_lang.py and each feature's tests), so here it lets every answer through."""
    import importlib

    for name in LANGUAGE_CHECKED:
        monkeypatch.setattr(importlib.import_module(name), "written_in", lambda *_: True)


@pytest.fixture
def db():
    url = env_or_default("TEST_DATABASE_URL", "sqlite://")
    engine = make_test_engine(url)  # refuses an unsafe PostgreSQL URL before any connection
    verify_identity(engine, url)  # PostgreSQL: SELECT current_database() must name the approved database, before anything is dropped
    if engine.dialect.name == "postgresql":
        with engine.begin() as conn:  # cv_document_chunks uses the pgvector type; create_all does not add extensions
            conn.execute(text("CREATE EXTENSION IF NOT EXISTS vector"))
    Base.metadata.drop_all(engine)
    Base.metadata.create_all(engine)
    session = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)()
    yield session
    session.close()
    Base.metadata.drop_all(engine)
    engine.dispose()


@pytest.fixture
def client(db):
    app.dependency_overrides[get_db] = lambda: db
    yield TestClient(app)
    app.dependency_overrides.clear()


PASSWORD = "secret123"
_PASSWORD_HASH = hash_password(PASSWORD)


def auth(user: User) -> dict:
    return {"Authorization": f"Bearer {create_access_token(user.id)}"}


@pytest.fixture
def world(db):
    """Two companies with one recruiter each, a seeker, and draft jobs."""
    acme, other = Company(name="Acme"), Company(name="Other")
    db.add_all([acme, other])
    db.flush()
    recruiter = User(email="hr@acme.test", password_hash=_PASSWORD_HASH, role="company", company_id=acme.id)
    rival = User(email="hr@other.test", password_hash=_PASSWORD_HASH, role="company", company_id=other.id)
    # Consented like every registered seeker (CV upload needs AI consent)
    now = datetime.now(UTC)
    seeker = User(
        email="me@seeker.test",
        password_hash=_PASSWORD_HASH,
        role="seeker",
        consent_privacy_at=now,
        consent_ai_at=now,
        consent_version=settings.CONSENT_VERSION,
    )
    jd = "Java/Spring 백엔드 API 개발"
    job = JobPosting(company_id=acme.id, title="Backend Engineer", description=jd)
    job2 = JobPosting(company_id=acme.id, title="Platform Engineer", description=jd)
    rival_job = JobPosting(company_id=other.id, title="Rival job", description=jd)
    db.add_all([recruiter, rival, seeker, job, job2, rival_job])
    db.commit()
    return {
        "job": job,
        "job2": job2,
        "rival_job": rival_job,
        "acme": acme,
        "recruiter": auth(recruiter),
        "rival": auth(rival),
        "seeker": auth(seeker),
    }
