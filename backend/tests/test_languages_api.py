"""The product languages (docs/DECISIONS.md D119): the user's UI language and the job's language."""
from app.models import User

from .test_jobs_api import create, make_published


def test_the_user_language_starts_english_and_follows_the_ui(client, world):
    h = world["seeker"]
    assert client.get("/api/users/me", headers=h).json()["locale"] == "en"
    r = client.patch("/api/users/me", json={"locale": "vi"}, headers=h)
    assert r.status_code == 200 and r.json()["locale"] == "vi"
    assert client.patch("/api/users/me", json={"display_name": "Kim"}, headers=h).json()["locale"] == "vi"  # untouched when absent
    assert client.patch("/api/users/me", json={"locale": None}, headers=h).json()["locale"] == "vi"
    assert client.patch("/api/users/me", json={"locale": "fr"}, headers=h).status_code == 422


def test_a_job_takes_the_recruiters_language_unless_one_is_given(client, world, db):
    recruiter = db.query(User).filter_by(email="hr@acme.test").one()
    recruiter.locale = "ko"
    db.commit()
    h = world["recruiter"]
    assert create(client, h).json()["language"] == "ko"
    assert create(client, h, language="vi").json()["language"] == "vi"
    assert create(client, h, language="fr").status_code == 422


def test_a_draft_changes_its_language_and_a_published_job_cannot(client, world):
    h = world["recruiter"]
    draft = create(client, h).json()
    r = client.patch(f"/api/jobs/{draft['id']}", json={"language": "ko"}, headers=h)
    assert r.status_code == 200 and r.json()["language"] == "ko"
    assert client.patch(f"/api/jobs/{draft['id']}", json={"language": None}, headers=h).status_code == 422
    published = make_published(client, h)
    r = client.patch(f"/api/jobs/{published['id']}", json={"language": "vi"}, headers=h)
    assert r.status_code == 409 and r.json()["code"] == "JOB_FIELD_LOCKED" and r.json()["fields"] == ["language"]


def test_seeker_ai_text_follows_the_locale_and_each_language_is_its_own_result(client, db, world):
    from .test_career_api import _interview, _job, _roadmap, _rows
    from .test_recommendations_api import _seeker

    _, h = _seeker(client, db)
    job_id = _job(client, world)
    english = _interview(client, h, job_id).json()["questions"]
    client.patch("/api/users/me", json={"locale": "ko"}, headers=h)
    korean = _interview(client, h, job_id).json()["questions"]
    assert [q["criterion_id"] for q in korean] == [q["criterion_id"] for q in english]
    assert korean[0]["question"] != english[0]["question"] and any("요" in q["question"] for q in korean)
    client.patch("/api/users/me", json={"locale": "vi"}, headers=h)
    steps = _roadmap(client, h, job_id).json()["steps"]
    assert steps and all(s["goal"] for s in steps)
    assert sorted((c.kind, c.language) for c in _rows(db)) == [("interview", "en"), ("interview", "ko"), ("roadmap", "vi")]
    client.patch("/api/users/me", json={"locale": "en"}, headers=h)
    assert _interview(client, h, job_id).json()["questions"] == english  # the stored English result, not a new one
