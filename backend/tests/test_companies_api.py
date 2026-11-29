from datetime import UTC, datetime

from app.models import Application, CriterionScore, CvDocument, CvProfile, Evaluation, JobCriterion, User
from app.models.application import ApplicationStatus, EvaluationStatus
from app.models.job import JobStatus


def test_owner_edits_profile(client, world):
    body = {"name": "Acme Korea", "intro": "B2B SaaS", "talent_profile": "주도적으로 문제를 정의하는 사람"}
    r = client.put("/api/companies/me", json=body, headers=world["recruiter"])
    assert r.status_code == 200
    assert r.json() == {"id": world["acme"].id, **body}


def test_public_profile(client, world):
    r = client.get(f"/api/companies/{world['acme'].id}", headers=world["seeker"])
    assert r.status_code == 200 and r.json()["name"] == "Acme"
    assert set(r.json()) == {"id", "name", "intro", "talent_profile", "projects"}
    assert r.json()["projects"] == []
    assert client.get("/api/companies/9999", headers=world["seeker"]).status_code == 404


def test_seeker_cannot_edit(client, world):
    assert client.put("/api/companies/me", json={"name": "x"}, headers=world["seeker"]).status_code == 403
    assert client.get("/api/companies/me", headers=world["seeker"]).status_code == 403
    assert client.get("/api/companies/me/overview", headers=world["seeker"]).status_code == 403


def test_limits(client, world):
    r = client.put("/api/companies/me", json={"name": "Acme", "talent_profile": "가" * 1001}, headers=world["recruiter"])
    assert r.status_code == 422


def test_company_overview_aggregates_own_jobs_and_applications(client, db, world):
    job = world["job"]
    job.status = JobStatus.PUBLISHED
    crit = JobCriterion(
        job_id=job.id,
        name="Backend API",
        description="Spring",
        category="skill",
        weight=100,
        position=0,
        guardrail_version="v1",
    )
    db.add(crit)
    db.flush()

    seeker_user = db.query(User).filter(User.email == "me@seeker.test").one()
    doc = CvDocument(
        seeker_id=seeker_user.id,
        file_name="cv.pdf",
        sha256="a" * 64,
        pages=1,
        masked_text="Java Spring 4 years",
    )
    db.add(doc)
    db.flush()
    profile = CvProfile(
        cv_document_id=doc.id,
        seeker_id=seeker_user.id,
        version=1,
        schema_version="v1",
        method="rules",
        confirmed_at=datetime.now(UTC),
    )
    db.add(profile)
    db.flush()

    app_row = Application(job_id=job.id, seeker_id=seeker_user.id, cv_profile_id=profile.id, status=ApplicationStatus.SUBMITTED)
    ev = Evaluation(job_id=job.id, cv_profile_id=profile.id, status=EvaluationStatus.DONE)
    db.add_all([app_row, ev])
    db.flush()
    db.add(CriterionScore(evaluation_id=ev.id, job_criteria_id=crit.id, score=84, level=4, reason="Strong", evidence=["Java"], method="rule:skill"))
    db.commit()

    r = client.get("/api/companies/me/overview", headers=world["recruiter"])
    assert r.status_code == 200
    body = r.json()
    assert body["published_count"] == 1
    assert body["draft_count"] == 1
    assert body["closed_count"] == 0
    assert body["total_applicants"] == 1
    assert body["strong_fit_count"] == 1
    assert body["pending_evaluations"] == 0
    assert body["stage_counts"]["submitted"] == 1
    assert len(body["weekly_counts"]) == 6
    assert sum(b["count"] for b in body["weekly_counts"]) == 1
    assert len(body["recent_applications"]) == 1
    assert body["recent_applications"][0]["fit"] == 84.0
    assert body["recent_applications"][0]["job_title"] == "Backend Engineer"
    assert "for reference only" in body["notice"]

    jobs_by_id = {j["id"]: j for j in body["jobs"]}
    assert jobs_by_id[job.id]["applicant_count"] == 1
    assert jobs_by_id[world["job2"].id]["applicant_count"] == 0

    # Rival company sees only its own job and zero applicants
    rival = client.get("/api/companies/me/overview", headers=world["rival"])
    assert rival.status_code == 200
    assert rival.json()["total_applicants"] == 0
    assert len(rival.json()["jobs"]) == 1
