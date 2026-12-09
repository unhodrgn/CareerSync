"""Deleting a CV or an account (D122)."""
from sqlalchemy import select

from app.models import Application, Company, CvDocument, CvProfile, JobPosting, User
from tests.conftest import _PASSWORD_HASH, auth
from tests.test_applications_api import CRITERIA, confirm, upload


def _publish(client, world) -> int:
    h, job_id = world["recruiter"], world["job"].id
    assert client.put(f"/api/jobs/{job_id}/criteria", json={"items": CRITERIA}, headers=h).status_code == 200
    assert client.post(f"/api/jobs/{job_id}/publish", headers=h).status_code == 200
    return job_id


def _delete_account(client, headers, email):
    return client.request("DELETE", "/api/users/me", json={"confirm_email": email}, headers=headers)


def test_a_seeker_deletes_a_cv_with_every_version(client, db, world):
    h = world["seeker"]
    cv = upload(client, h).json()
    assert confirm(client, h, cv).status_code == 200  # a second version of the same CV
    assert client.delete(f"/api/cv/{cv['id']}", headers=h).status_code == 204
    assert db.scalars(select(CvDocument)).all() == [] and db.scalars(select(CvProfile)).all() == []
    assert client.get("/api/cv/me", headers=h).status_code == 404


def test_a_cv_used_by_an_application_is_not_deleted_and_someone_else_cannot_delete_it(client, db, world):
    h = world["seeker"]
    cv = upload(client, h).json()
    assert confirm(client, h, cv).status_code == 200
    assert client.delete(f"/api/cv/{cv['id']}", headers=world["rival"]).status_code == 403  # a company account
    other = User(email="other@seeker.test", password_hash=_PASSWORD_HASH, role="seeker")
    db.add(other)
    db.commit()
    assert client.delete(f"/api/cv/{cv['id']}", headers=auth(other)).status_code == 404  # never says whose it is
    assert client.post(f"/api/jobs/{_publish(client, world)}/applications", headers=h).status_code in (200, 201)
    r = client.delete(f"/api/cv/{cv['id']}", headers=h)
    assert r.status_code == 409 and r.json()["code"] == "CV_IN_USE"
    assert db.scalars(select(CvDocument)).all() != []


def test_a_seeker_deletes_the_account_with_its_applications_after_typing_the_email(client, db, world):
    h = world["seeker"]
    cv = upload(client, h).json()
    assert confirm(client, h, cv).status_code == 200
    assert client.post(f"/api/jobs/{_publish(client, world)}/applications", headers=h).status_code in (200, 201)
    wrong = _delete_account(client, h, "someone@else.test")
    assert wrong.status_code == 422 and wrong.json()["code"] == "DELETE_CONFIRM_MISMATCH"
    assert _delete_account(client, h, " ME@seeker.test ").status_code == 204  # case and spaces do not matter
    assert db.scalar(select(User).where(User.email == "me@seeker.test")) is None
    assert db.scalars(select(Application)).all() == []
    assert client.get("/api/users/me", headers=h).status_code == 401


def test_a_company_member_leaves_alone_and_the_last_member_takes_the_company_with_it(client, db, world):
    acme = world["acme"]
    second = User(email="lead@acme.test", password_hash=_PASSWORD_HASH, role="company", company_id=acme.id)
    db.add(second)
    db.commit()
    assert _delete_account(client, world["recruiter"], "hr@acme.test").status_code == 204
    assert db.get(Company, acme.id) is not None  # another member is left
    assert _delete_account(client, auth(second), "lead@acme.test").status_code == 204
    db.expire_all()
    assert db.get(Company, acme.id) is None
    assert db.scalars(select(JobPosting).where(JobPosting.company_id == acme.id)).all() == [] or db.bind.dialect.name == "sqlite"  # SQLite runs without FK cascades
    assert db.scalar(select(Company).where(Company.name == "Other")) is not None
