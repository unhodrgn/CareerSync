"""List endpoints run the same number of SQL statements for 2 rows as for 6 (no per-row queries, item 2.5)."""
from contextlib import contextmanager
from datetime import UTC, datetime

from sqlalchemy import event, select

from app.models import TalentOffer, User

from .conftest import auth
from .test_applications_api import job, ready_seeker  # noqa: F401  (job is a fixture)
from .test_jobs_api import make_published
from .test_recommendations_api import _done
from .test_talent_api import _anon, _public_seeker, queued  # noqa: F401  (queued is a fixture)


@contextmanager
def _sql_count(db):
    count = [0]

    def before(*_):
        count[0] += 1

    engine = db.get_bind()
    event.listen(engine, "before_cursor_execute", before)
    try:
        yield count
    finally:
        event.remove(engine, "before_cursor_execute", before)


def _measured(db, call, status=200) -> int:
    db.expunge_all()  # like a fresh request session: nothing already loaded
    with _sql_count(db) as count:
        r = call()
    assert r.status_code == status, r.json()
    return count[0]


def _public(client, db, job_id, start, end):
    users = []
    for i in range(start, end):
        user, _, cv = _public_seeker(client, db, f"s{i}@seeker.test")
        _done(db, job_id, cv, 80)
        users.append(user)
    return users


def test_talent_list(client, db, world, queued):
    job_id = make_published(client, world["recruiter"])["id"]
    call = lambda: client.get(f"/api/jobs/{job_id}/talent", headers=world["recruiter"])  # noqa: E731
    _public(client, db, job_id, 0, 2)
    call()
    small = _measured(db, call)
    _public(client, db, job_id, 2, 6)
    assert len(call().json()["items"]) == 6
    assert _measured(db, call) == small


def test_offer_create(client, db, world, queued):
    job_id = make_published(client, world["recruiter"])["id"]
    users = _public(client, db, job_id, 0, 2)
    send = lambda user: lambda: client.post(  # noqa: E731
        "/api/talent-offers", json={"job_id": job_id, "anonymous_id": _anon(world, user)}, headers=world["recruiter"]
    )
    small = _measured(db, send(users[0]), 201)
    users += _public(client, db, job_id, 2, 6)
    assert _measured(db, send(users[1]), 201) == small


def _offers(db, company_id, job_id, seekers, statuses=("pending",)):
    for i, seeker_id in enumerate(seekers):
        db.add(TalentOffer(company_id=company_id, seeker_id=seeker_id, job_id=job_id,
                           status=statuses[i % len(statuses)], created_at=datetime.now(UTC)))
    db.commit()


def test_sent_offers(client, db, world, queued):
    job_id = make_published(client, world["recruiter"])["id"]
    users = _public(client, db, job_id, 0, 6)
    call = lambda: client.get("/api/talent-offers/sent", headers=world["recruiter"])  # noqa: E731
    _offers(db, world["acme"].id, job_id, [u.id for u in users[:2]], ("pending", "accepted"))
    call()
    small = _measured(db, call)
    _offers(db, world["acme"].id, job_id, [u.id for u in users[2:]], ("pending", "accepted"))
    assert len(call().json()) == 6
    assert _measured(db, call) == small


def test_received_offers(client, db, world, queued):
    seeker = db.scalars(select(User).where(User.email == "me@seeker.test")).one()
    jobs = [make_published(client, world["recruiter"], title=f"Job {i}")["id"] for i in range(6)]
    call = lambda: client.get("/api/talent-offers/mine", headers=auth(seeker))  # noqa: E731
    for job_id in jobs[:2]:
        _offers(db, world["acme"].id, job_id, [seeker.id], ("rejected",))
    call()
    small = _measured(db, call)
    for job_id in jobs[2:]:
        _offers(db, world["acme"].id, job_id, [seeker.id], ("rejected",))
    assert len(call().json()) == 6
    assert _measured(db, call) == small


def test_applicant_ranking(client, db, world, job, queued):
    call = lambda: client.get(f"/api/jobs/{job}/applications", headers=world["recruiter"])  # noqa: E731

    def apply(start, end):
        for i in range(start, end):
            h = ready_seeker(client, db, f"a{i}@seeker.test", "김지원")
            assert client.post(f"/api/jobs/{job}/applications", headers=h).status_code == 201

    apply(0, 2)
    call()
    small = _measured(db, call)
    apply(2, 6)
    assert len(call().json()["items"]) == 6
    assert _measured(db, call) == small
