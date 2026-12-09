"""Deadlines and "today" are Korean calendar dates (KST), whatever the server's time zone (D104)."""
from datetime import UTC, date, datetime

import pytest

from app.core import time as core_time
from app.models.job import JobPosting

from .test_applications_api import job, ready_seeker  # noqa: F401  (job is a fixture)

DEADLINE = date(2030, 12, 4)


@pytest.fixture
def clock(monkeypatch):
    def set_utc(*args):
        moment = datetime(*args, tzinfo=UTC)

        class Frozen(datetime):
            @classmethod
            def now(cls, tz=None):
                return moment.astimezone(tz) if tz else moment.replace(tzinfo=None)

        monkeypatch.setattr(core_time, "datetime", Frozen)

    return set_utc


@pytest.mark.parametrize(
    ("utc", "status"),
    [
        ((2030, 12, 4, 14, 30), 201),  # 23:30 KST on the deadline: still open
        ((2030, 12, 4, 16, 30), 409),  # 01:30 KST the next day: closed, though it is still Dec 4 in UTC
    ],
)
def test_the_deadline_ends_at_midnight_kst(client, db, world, job, clock, utc, status):
    h = ready_seeker(client, db, "kim@seeker.test", "김지원")
    db.get(JobPosting, job).deadline = DEADLINE
    db.commit()
    clock(*utc)
    r = client.post(f"/api/jobs/{job}/applications", headers=h)
    assert r.status_code == status, r.json()


def test_today_follows_kst(clock):
    clock(2030, 12, 31, 15, 0)  # 00:00 KST on Jan 1
    assert core_time.kst_today() == date(2031, 1, 1) and core_time.kst_ym() == "2031-01"
