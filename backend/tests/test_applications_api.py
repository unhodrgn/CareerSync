"""CV upload → confirm → apply → background evaluation → ranked list and evidence."""
from datetime import UTC, datetime

import pytest

from ai.tests.helpers import SAMPLE_CV, FakeLLM, make_pdf
from app.core.config import settings
from app.models import CvProfile, Evaluation, User
from app.schemas.application import AI_NOTICE
from app.services import ai_runtime, verification_service
from tests.conftest import _PASSWORD_HASH, auth


@pytest.fixture(autouse=True)
def _fresh_verification_counts():
    verification_service.reset_counts()
    yield
    verification_service.reset_counts()

CRITERIA = [
    {"name": "Java 활용 능력", "category": "skill", "weight": 30},
    {"name": "Spring 경험", "category": "skill", "weight": 25},
    {"name": "경력 3년 이상", "category": "experience", "weight": 20},
    {"name": "프로젝트 경험", "category": "project", "weight": 15, "description": "추천 시스템이나 API 설계 경험"},
    {"name": "관련 자격증", "category": "certificate", "weight": 10},
]
JUNIOR_CV = """박하은
이메일: haeun@example.com

프로젝트
학교 과제 게시판 2025.03 ~ 2025.06
- Java로 게시판 구현

학력
한빛대학교 경영학과 학사 2021.03 ~ 2025.02
"""


def seeker(db, email, name):
    now = datetime.now(UTC)
    user = User(email=email, password_hash=_PASSWORD_HASH, role="seeker", display_name=name, consent_privacy_at=now, consent_ai_at=now)
    db.add(user)
    db.commit()
    return auth(user)


@pytest.fixture
def job(client, world):
    h, job_id = world["recruiter"], world["job"].id
    assert client.put(f"/api/jobs/{job_id}/criteria", json={"items": CRITERIA}, headers=h).status_code == 200
    assert client.post(f"/api/jobs/{job_id}/publish", headers=h).status_code == 200
    return job_id


def upload(client, headers, text=SAMPLE_CV):
    return client.post("/api/cv", files={"file": ("cv.pdf", make_pdf(text), "application/pdf")}, headers=headers)


def confirm(client, headers, cv):
    return client.put(f"/api/cv/{cv['id']}", json={"profile": cv["profile"], "confirm": True}, headers=headers)


def ready_seeker(client, db, email, name, text=SAMPLE_CV):
    h = seeker(db, email, name)
    cv = upload(client, h, text).json()
    assert confirm(client, h, cv).status_code == 200
    return h


def test_upload_masks_pii_and_structures(client, db):
    h = seeker(db, "kim@seeker.test", "김지원")
    r = upload(client, h)
    assert r.status_code == 201, r.json()
    cv = r.json()
    assert cv["version"] == 1 and cv["confirmed"] is False and cv["method"] == "rules"
    assert {"email", "phone", "name"} <= set(cv["masked_kinds"])
    assert "Java" in cv["profile"]["skills"]
    assert cv["total_experience_months"] > 60
    assert "jiwon.kim@example.com" not in str(cv)


def test_cv_profile_is_stored_relationally(client, db):
    h = seeker(db, "relational@seeker.test", "김지원")
    body = upload(client, h).json()

    row = db.get(CvProfile, body["id"])
    assert row is not None
    assert "Java" in [skill.skill_name for skill in row.skills]
    assert row.experiences
    assert row.projects
    assert row.educations
    assert row.summary == body["profile"]["summary"]


def test_upload_rejects_non_pdf_and_company_users(client, db, world):
    h = seeker(db, "kim@seeker.test", "김지원")
    r = client.post("/api/cv", files={"file": ("cv.txt", b"hello", "text/plain")}, headers=h)
    assert r.status_code == 422 and r.json()["code"] == "CV_NOT_PDF"
    assert upload(client, world["recruiter"]).status_code == 403


def test_edit_creates_new_confirmed_version(client, db):
    h = seeker(db, "kim@seeker.test", "김지원")
    cv = upload(client, h).json()
    cv["profile"]["skills"].append("스프링부트")
    r = confirm(client, h, cv)
    assert r.status_code == 200
    body = r.json()
    assert body["version"] == 2 and body["confirmed"] and body["method"] == "seeker"
    assert body["profile"]["skills"].count("Spring") == 1  # alias normalized, no duplicate
    assert client.get("/api/cv/me", headers=h).json()["id"] == body["id"]


def test_cv_is_private(client, db):
    h = seeker(db, "kim@seeker.test", "김지원")
    other = seeker(db, "park@seeker.test", "박하은")
    cv = upload(client, h).json()
    assert client.get(f"/api/cv/{cv['id']}", headers=other).status_code == 404


def test_apply_needs_confirmed_cv(client, db, job):
    h = seeker(db, "kim@seeker.test", "김지원")
    assert client.post(f"/api/jobs/{job}/applications", headers=h).json()["code"] == "CV_NOT_CONFIRMED"
    upload(client, h)
    assert client.post(f"/api/jobs/{job}/applications", headers=h).json()["code"] == "CV_NOT_CONFIRMED"


def test_apply_evaluates_and_ranks(client, db, world, job):
    kim = ready_seeker(client, db, "kim@seeker.test", "김지원")
    park = ready_seeker(client, db, "park@seeker.test", "박하은", JUNIOR_CV)
    r = client.post(f"/api/jobs/{job}/applications", headers=park)
    assert r.status_code == 201, r.json()
    assert client.post(f"/api/jobs/{job}/applications", headers=kim).status_code == 201
    assert client.post(f"/api/jobs/{job}/applications", headers=kim).json()["code"] == "ALREADY_APPLIED"
    assert client.get("/api/applications/mine", headers=kim).json()[0]["evaluation_status"] == "done"

    listing = client.get(f"/api/jobs/{job}/applications", headers=world["recruiter"]).json()
    names = [i["name"] for i in listing["items"]]
    assert names == ["김지원", "박하은"]
    top = listing["items"][0]
    assert top["rank"] == 1 and top["evaluation_status"] == "done" and top["status"] == "submitted"
    assert top["fit"] > listing["items"][1]["fit"]
    assert sum(c["weight"] for c in listing["criteria"]) == 100

    ev = client.get(f"/api/applications/{top['application_id']}/evaluation", headers=world["recruiter"]).json()
    assert ev["status"] == "done" and ev["fit"] == top["fit"]
    assert [i["name"] for i in ev["items"]] == [c["name"] for c in CRITERIA]
    for item in ev["items"]:
        assert item["score"] == 0 or item["evidence"]
    java = ev["items"][0]
    basis = java["direct_skill_basis"]
    skill, = basis["skills"]
    assert java["method"] == "rule:skill" and skill["skill"] == "Java"
    assert java["score"] == min(basis["cap"], basis["base"] + basis["bonus"] * len(skill["entries"]))
    assert skill["entries"]
    assert ev["items"][-1]["direct_skill_basis"] is None
    assert ev["summary"] and "for reference only" in ev["notice"]
    assert ev["embedding_model"] == "hashing-ngram-v1" and ev["prompt_version"] == "v3"


def test_weight_change_reranks_without_rescoring(client, db, world, job, monkeypatch):
    kim = ready_seeker(client, db, "kim@seeker.test", "김지원")
    app_id = client.post(f"/api/jobs/{job}/applications", headers=kim).json()["id"]
    h = world["recruiter"]
    evaluation_path = f"/api/applications/{app_id}/evaluation"
    before_detail = client.get(evaluation_path, headers=h).json()
    before = client.get(f"/api/jobs/{job}/applications", headers=h).json()["items"][0]["fit"]

    def boom(*a, **k):
        raise AssertionError("scoring must not run again")

    monkeypatch.setattr("app.services.evaluation_service.score_candidate", boom)
    current = client.get(f"/api/jobs/{job}/criteria", headers=h).json()["items"]
    reweighted = [{**c, "weight": w} for c, w in zip(current, [10, 10, 10, 60, 10], strict=True)]
    for c in reweighted:
        c.pop("position"), c.pop("importance")
    assert client.put(f"/api/jobs/{job}/criteria", json={"items": reweighted}, headers=h).status_code == 200
    after = client.get(f"/api/jobs/{job}/applications", headers=h).json()["items"][0]["fit"]
    assert after != before
    after_detail = client.get(evaluation_path, headers=h).json()
    assert [item["score"] for item in after_detail["items"]] == [item["score"] for item in before_detail["items"]]
    assert [item["fit_contribution"] for item in after_detail["items"]] == pytest.approx(
        [item["score"] * weight / 100 for item, weight in zip(after_detail["items"], [10, 10, 10, 60, 10], strict=True)]
    )
    assert round(sum(item["fit_contribution"] for item in after_detail["items"]), 1) == after


def test_recruiter_only_and_own_company_only(client, db, world, job):
    kim = ready_seeker(client, db, "kim@seeker.test", "김지원")
    app_id = client.post(f"/api/jobs/{job}/applications", headers=kim).json()["id"]
    assert client.get(f"/api/applications/{app_id}/evaluation", headers=kim).status_code == 403
    assert client.get(f"/api/applications/{app_id}/evaluation", headers=world["rival"]).status_code == 404
    assert client.get(f"/api/jobs/{job}/applications", headers=world["rival"]).status_code == 404
    assert client.put(f"/api/applications/{app_id}/status", json={"status": "interview"}, headers=world["rival"]).status_code == 404


def test_cv_source_is_masked_owner_only_and_pinned_to_application(client, db, world, job):
    kim = ready_seeker(client, db, "kim@seeker.test", "김지원")
    application = client.post(f"/api/jobs/{job}/applications", headers=kim)
    assert application.status_code == 201
    app_id = application.json()["id"]
    path = f"/api/applications/{app_id}/cv-source"

    response = client.get(path, headers=world["recruiter"])
    assert response.status_code == 200
    assert response.headers["cache-control"] == "no-store"
    source = response.json()
    assert (source["application_id"], source["job_id"]) == (app_id, job)
    assert "Java" in source["text"]
    assert "jiwon.kim@example.com" not in source["text"]
    assert "김지원" not in source["text"]

    latest = upload(client, kim, JUNIOR_CV).json()
    assert confirm(client, kim, latest).status_code == 200
    assert client.get(path, headers=world["recruiter"]).json() == source
    assert client.get(path, headers=world["rival"]).status_code == 404
    assert client.get(path, headers=kim).status_code == 403
    assert client.get(path).status_code == 401


def test_status_is_changed_only_by_recruiter(client, db, world, job):
    kim = ready_seeker(client, db, "kim@seeker.test", "김지원")
    app_id = client.post(f"/api/jobs/{job}/applications", headers=kim).json()["id"]
    r = client.put(f"/api/applications/{app_id}/status", json={"status": "interview"}, headers=world["recruiter"])
    assert r.status_code == 200 and r.json()["status"] == "interview"
    assert client.put(f"/api/applications/{app_id}/status", json={"status": "auto"}, headers=world["recruiter"]).status_code == 422



def test_quick_filters_keep_ranks(client, db, world, job, monkeypatch):
    kim = ready_seeker(client, db, "kim@seeker.test", "김지원")
    park = ready_seeker(client, db, "park@seeker.test", "박하은", JUNIOR_CV)
    lee = ready_seeker(client, db, "lee@seeker.test", "이서준")
    for h in (kim, park):
        assert client.post(f"/api/jobs/{job}/applications", headers=h).status_code == 201

    def broken(*a, **k):
        raise RuntimeError("model down")

    monkeypatch.setattr("app.services.evaluation_service.score_candidate", broken)
    assert client.post(f"/api/jobs/{job}/applications", headers=lee).status_code == 201
    monkeypatch.undo()

    h, url = world["recruiter"], f"/api/jobs/{job}/applications"
    full = client.get(url, headers=h).json()
    assert full["total_count"] == 3 and [i["name"] for i in full["items"]] == ["김지원", "박하은", "이서준"]
    by_name = {i["name"]: i for i in full["items"]}
    park_app = by_name["박하은"]["application_id"]
    assert client.put(f"/api/applications/{park_app}/status", json={"status": "interview"}, headers=h).status_code == 200

    def names(query):
        body = client.get(f"{url}?{query}", headers=h).json()
        assert body["total_count"] == 3
        return [(i["name"], i["rank"]) for i in body["items"]]

    # A filtered applicant keeps the rank it has in the full list
    assert names("status=interview") == [("박하은", 2)]
    assert names("status=interview&status=submitted") == [("김지원", 1), ("박하은", 2), ("이서준", None)]
    assert names("evaluation_status=failed") == [("이서준", None)]
    assert names("evaluation_status=done") == [("김지원", 1), ("박하은", 2)]
    # min_fit leaves out applicants without a Fit
    assert names("min_fit=0") == [("김지원", 1), ("박하은", 2)]
    assert names(f"min_fit={by_name['김지원']['fit']}") == [("김지원", 1)]
    assert names("status=submitted&evaluation_status=done") == [("김지원", 1)]

    for bad in ("status=auto", "min_fit=101", "min_fit=-1", "evaluation_status=running", "limit=0", "limit=201", "offset=-1"):
        assert client.get(f"{url}?{bad}", headers=h).status_code == 422, bad


def test_applicants_page_after_ranking_and_filters(client, db, world, job, monkeypatch):
    kim = ready_seeker(client, db, "kim@seeker.test", "김지원")
    park = ready_seeker(client, db, "park@seeker.test", "박하은", JUNIOR_CV)
    lee = ready_seeker(client, db, "lee@seeker.test", "이서준")
    for h in (kim, park):
        assert client.post(f"/api/jobs/{job}/applications", headers=h).status_code == 201
    monkeypatch.setattr("app.services.evaluation_service.run_in_background", lambda *a, **k: None)  # stays pending
    assert client.post(f"/api/jobs/{job}/applications", headers=lee).status_code == 201
    monkeypatch.undo()

    h, url = world["recruiter"], f"/api/jobs/{job}/applications"
    full = client.get(url, headers=h).json()
    assert [i["name"] for i in full["items"]] == ["김지원", "박하은", "이서준"]  # no limit: every applicant, as before
    assert (full["filtered_count"], full["pending_count"], full["limit"], full["offset"]) == (3, 1, None, 0)

    def page(query):
        body = client.get(f"{url}?{query}", headers=h).json()
        return body["total_count"], body["filtered_count"], body["pending_count"], [(i["name"], i["rank"]) for i in body["items"]]

    assert page("limit=2") == (3, 3, 1, [("김지원", 1), ("박하은", 2)])
    assert page("limit=2&offset=2") == (3, 3, 1, [("이서준", None)])
    assert page("limit=1&offset=1&evaluation_status=done") == (3, 2, 1, [("박하은", 2)])  # paged after the filter, rank kept
    assert page("limit=2&offset=9") == (3, 3, 1, [])
    assert client.get(f"{url}?status=interview", headers=world["rival"]).status_code == 404


def test_failed_evaluation_can_be_retried(client, db, world, job, monkeypatch):
    kim = ready_seeker(client, db, "kim@seeker.test", "김지원")

    def broken(*a, **k):
        raise RuntimeError("model down at db-host:5432")

    monkeypatch.setattr("app.services.evaluation_service.score_candidate", broken)
    app_id = client.post(f"/api/jobs/{job}/applications", headers=kim).json()["id"]
    h = world["recruiter"]
    ev = client.get(f"/api/applications/{app_id}/evaluation", headers=h).json()
    assert ev["status"] == "failed" and ev["error"] == "RuntimeError" and ev["fit"] is None  # the type only: no internal detail (issue 35)
    row = client.get(f"/api/jobs/{job}/applications", headers=h).json()["items"][0]
    assert row["rank"] is None and row["evaluation_status"] == "failed"

    monkeypatch.undo()
    assert client.post(f"/api/applications/{app_id}/evaluation/retry", headers=h).status_code == 200
    assert client.get(f"/api/applications/{app_id}/evaluation", headers=h).json()["status"] == "done"
    assert client.post(f"/api/applications/{app_id}/evaluation/retry", headers=h).json()["code"] == "EVALUATION_DONE"


def test_no_personal_data_reaches_the_llm(client, db, world, job, monkeypatch):
    llm = FakeLLM(
        {"skills": ["Java"], "experiences": [], "summary": ""},
        {"level": 75, "reason": "API 설계", "evidence": ["Python, FastAPI로 추천 API 설계 및 팀 리드"]},
    )
    monkeypatch.setattr(ai_runtime, "llm", lambda: llm)
    h = seeker(db, "kim@seeker.test", "김지원")
    cv = upload(client, h).json()
    confirm(client, h, cv)
    client.post(f"/api/jobs/{job}/applications", headers=h)
    assert len(llm.calls) == 2
    for _system, user in llm.calls:
        for secret in ("jiwon.kim@example.com", "010-1234-5678", "김지원", "테헤란로"):
            assert secret not in user
    ev = db.query(Evaluation).one()
    assert ev.llm_model == "fake-llm"


# The account name also romanized, and a labeled reference (D39); gender, age and military service in a personal line, an
# experience line and a 병역사항 block (D115: `clean_cv` keeps them from every model)
PRIVATE_CV = (
    SAMPLE_CV.replace("김지원\n", "김지원 | Jiwon Kim\n", 1)
    .replace("생년월일: 1997.05.12\n", "생년월일: 1997.05.12\n성별: 남  나이: 만 27세 (1997년생)\n", 1)
    .replace("- Java, Spring Boot 기반 주문 API 개발\n", "- Java, Spring Boot 기반 주문 API 개발 (군필, 27세)\n", 1)
    + "추천인: 박서준 팀장 (넥스트코드)\n- KIM JI-WON 명의로 사내 기술 발표\n"
    + "\n병역사항\n육군 병장 만기전역 2016.03 ~ 2017.12\n"
)
PERSONAL_FACTS = ("성별", "27세", "1997년생", "군필", "병장", "만기전역")


def test_no_personal_data_reaches_the_llm_on_any_seeker_path(client, db, world, job, monkeypatch):
    """CV structuring, scoring, the CV review, interview questions and the roadmap. Every call is recorded and then
    fails, so each feature falls back to its rules or template."""
    llm = FakeLLM()
    monkeypatch.setattr(ai_runtime, "llm", lambda: llm)
    monkeypatch.setattr(ai_runtime, "mode", lambda: "llm")
    h = seeker(db, "kim@seeker.test", "김지원")
    db.query(User).filter_by(email="kim@seeker.test").update({"consent_version": settings.CONSENT_VERSION})
    db.commit()
    gap_job = world["job2"].id  # names a skill the CV lacks, so the roadmap asks the LLM
    kubernetes = [{"name": "Kubernetes 운영 경험", "category": "skill", "weight": 100}]
    assert client.put(f"/api/jobs/{gap_job}/criteria", json={"items": kubernetes}, headers=world["recruiter"]).status_code == 200
    assert client.post(f"/api/jobs/{gap_job}/publish", headers=world["recruiter"]).status_code == 200

    cv = confirm(client, h, upload(client, h, PRIVATE_CV).json()).json()
    assert all(fact in cv["masked_text"] for fact in PERSONAL_FACTS)  # stored as uploaded; only the model's view is cleaned
    assert client.post(f"/api/jobs/{job}/applications", headers=h).status_code == 201
    assert client.post(f"/api/cv/{cv['id']}/review", headers=h).status_code == 200
    assert client.post(f"/api/jobs/{job}/interview-questions", headers=h).status_code == 200
    assert client.post(f"/api/jobs/{gap_job}/roadmap", headers=h).status_code == 200

    prompts = [user for _system, user in llm.calls]
    assert any("<gaps>" in p for p in prompts)  # roadmap
    assert sum("<cv_excerpts>" in p for p in prompts) >= 2  # rubric scoring and interview questions
    assert len(prompts) >= 5  # and CV structuring and the CV review
    for p in prompts:
        for secret in ("jiwon.kim@example.com", "010-1234-5678", "테헤란로", "김지원", "jiwon kim", "kim ji-won", "박서준", *PERSONAL_FACTS):
            assert secret not in p.lower()


def test_no_personal_data_reaches_the_llm_on_the_company_verification_path(client, db, world, job, monkeypatch):
    """The recruiter's CV verification questions (`verification_service` -> `ai/career/verification.py`) send the model only the
    masked and scrubbed CV. The call is recorded and then fails, so the questions fall back to the rules. One more claim line names
    the account holder, so a line that carries personal data is among the quotes the prompt is built from."""
    llm = FakeLLM()
    monkeypatch.setattr(ai_runtime, "llm", lambda: llm)
    monkeypatch.setattr(ai_runtime, "mode", lambda: "llm")
    h = seeker(db, "kim@seeker.test", "김지원")
    db.query(User).filter_by(email="kim@seeker.test").update({"consent_version": settings.CONSENT_VERSION})
    db.commit()
    after = "- Kotlin, Spring, Redis로 결제 서비스 운영\n"
    assert after in PRIVATE_CV
    # it repeats the words of the 프로젝트 경험 criterion, so it ranks among the few quotes the prompt keeps
    text = PRIVATE_CV.replace(after, after + "- 김지원 개인 명의로 추천 시스템이나 API 설계 구축 및 운영\n", 1)
    confirm(client, h, upload(client, h, text).json())
    app_id = client.post(f"/api/jobs/{job}/applications", headers=h).json()["id"]

    llm.calls.clear()  # what upload and scoring sent is the seeker test's business
    r = client.post(f"/api/applications/{app_id}/verification-questions", headers=world["recruiter"])
    assert r.status_code == 200, r.json()
    assert r.json()["method"] == "rules" and r.json()["questions"]  # the model call failed, the rules answered

    assert len(llm.calls) == 1  # the verification prompt, and nothing else
    prompt = llm.calls[0][1]
    assert "Verified CV quotes" in prompt and "[NAME]" in prompt  # it was built from the masked claim lines, the named one included
    for secret in ("jiwon.kim@example.com", "010-1234-5678", "테헤란로", "김지원", "jiwon kim", "kim ji-won", "박서준", *PERSONAL_FACTS):
        assert secret not in prompt.lower()


def test_verification_questions_auth_consent_and_daily_limit(client, db, world, job, monkeypatch):
    h = seeker(db, "kim2@seeker.test", "김지원")
    confirm(client, h, upload(client, h).json())
    app_id = client.post(f"/api/jobs/{job}/applications", headers=h).json()["id"]

    # Auth: guests, seekers, and other companies are denied
    assert client.post(f"/api/applications/{app_id}/verification-questions").status_code == 401
    assert client.post(f"/api/applications/{app_id}/verification-questions", headers=h).status_code == 403
    assert client.post(f"/api/applications/{app_id}/verification-questions", headers=world["rival"]).status_code == 404

    # LLM quota & fallback
    quote = "- Kotlin, Spring, Redis로 결제 서비스 운영"
    payload = {
        "questions": [
            {
                "question": "결제 서비스 운영 시 트래픽 병목을 어떻게 모니터링하고 개선하셨나요?",
                "criterion_id": 0,  # placeholder filled per job criteria below
                "cv_quote": quote,
                "reason": "운영 규모와 본인 기여 확인 필요",
                "check_points": ["트래픽 규모", "본인 기여"],
            }
        ]
    }
    first_cid = client.get(f"/api/jobs/{job}/criteria", headers=world["recruiter"]).json()["items"][0]["id"]
    payload["questions"][0]["criterion_id"] = first_cid
    llm = FakeLLM(payload)
    monkeypatch.setattr(ai_runtime, "llm", lambda: llm)
    monkeypatch.setattr(settings, "COMPANY_DAILY_LLM_VERIFICATIONS", 1)

    r1 = client.post(f"/api/applications/{app_id}/verification-questions", headers=world["recruiter"])
    assert r1.status_code == 200 and r1.json()["method"] == "llm:fake-llm" and r1.json()["limited"] is False
    r2 = client.post(f"/api/applications/{app_id}/verification-questions", headers=world["recruiter"])
    assert r2.status_code == 200 and r2.json()["method"] == "rules" and r2.json()["limited"] is True

    # Consent withdrawn: 409 AI_CONSENT_WITHDRAWN
    db.query(User).filter_by(email="kim2@seeker.test").update({"consent_ai_at": None})
    db.commit()
    r3 = client.post(f"/api/applications/{app_id}/verification-questions", headers=world["recruiter"])
    assert r3.status_code == 409 and r3.json()["code"] == "AI_CONSENT_WITHDRAWN"


def test_jd_analysis_suggests_criteria(client, world):
    job_id = world["job"].id
    r = client.post(f"/api/jobs/{job_id}/analyze", headers=world["recruiter"])
    assert r.status_code == 200
    body = r.json()
    assert body["method"] == "rules"
    assert {"Java", "Spring"} <= set(body["analysis"]["profile"]["required_skills"])
    assert sum(c["weight"] for c in body["analysis"]["criteria"]) == 100
    assert client.post(f"/api/jobs/{job_id}/analyze", headers=world["rival"]).status_code == 404


def test_ai_responses_carry_the_notice(client, db, world):
    h = seeker(db, "kim@seeker.test", "김지원")
    cv = upload(client, h).json()
    assert cv["notice"] == AI_NOTICE
    assert client.get("/api/cv/me", headers=h).json()["notice"] == AI_NOTICE
    assert client.get(f"/api/cv/{cv['id']}", headers=h).json()["notice"] == AI_NOTICE
    assert confirm(client, h, cv).json()["notice"] == AI_NOTICE
    analysis = client.post(f"/api/jobs/{world['job'].id}/analyze", headers=world["recruiter"]).json()
    assert analysis["notice"] == AI_NOTICE
