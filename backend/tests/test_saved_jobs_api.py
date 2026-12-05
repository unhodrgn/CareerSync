"""Saved jobs of a signed-in seeker (D108): ids only, newest first, idempotent, only jobs the seeker can see."""
from datetime import UTC, datetime

from app.core.config import settings
from app.models import SavedJob, User
from app.models.job import JobStatus

from .conftest import _PASSWORD_HASH, auth

URL = "/api/users/me/saved-jobs"


def publish(db, *jobs):
    for job in jobs:
        job.status = JobStatus.PUBLISHED
        job.published_at = datetime.now(UTC)
    db.commit()


def test_save_list_and_remove(client, db, world):
    job, job2 = world["job"], world["job2"]
    publish(db, job, job2)
    h = world["seeker"]
    assert client.get(URL, headers=h).json() == {"job_ids": []}
    assert client.put(f"{URL}/{job.id}", headers=h).status_code == 204
    assert client.put(f"{URL}/{job2.id}", headers=h).status_code == 204
    assert client.put(f"{URL}/{job.id}", headers=h).status_code == 204  # saving again changes nothing
    assert client.get(URL, headers=h).json() == {"job_ids": [job2.id, job.id]}  # newest first
    assert db.query(SavedJob).count() == 2

    assert client.delete(f"{URL}/{job2.id}", headers=h).status_code == 204
    assert client.delete(f"{URL}/{job2.id}", headers=h).status_code == 204  # removing again changes nothing
    assert client.get(URL, headers=h).json() == {"job_ids": [job.id]}


def test_only_visible_jobs_and_only_seekers(client, db, world):
    h = world["seeker"]
    draft = world["job"]  # still a draft: the seeker cannot see it
    assert client.put(f"{URL}/{draft.id}", headers=h).status_code == 404
    assert client.put(f"{URL}/999999", headers=h).status_code == 404
    assert client.put(f"{URL}/2147483648", headers=h).status_code == 422
    for method in ("get", "put", "delete"):
        path = URL if method == "get" else f"{URL}/{draft.id}"
        assert getattr(client, method)(path, headers=world["recruiter"]).status_code == 403
        assert getattr(client, method)(path).status_code == 401


def test_each_seeker_sees_only_their_own(client, db, world):
    job = world["job"]
    publish(db, job)
    now = datetime.now(UTC)
    other = User(email="other@seeker.test", password_hash=_PASSWORD_HASH, role="seeker", consent_privacy_at=now, consent_ai_at=now, consent_version=settings.CONSENT_VERSION)
    db.add(other)
    db.commit()
    assert client.put(f"{URL}/{job.id}", headers=world["seeker"]).status_code == 204
    assert client.get(URL, headers=auth(other)).json() == {"job_ids": []}
    assert client.delete(f"{URL}/{job.id}", headers=auth(other)).status_code == 204  # removes only the caller's own
    assert client.get(URL, headers=world["seeker"]).json() == {"job_ids": [job.id]}
