"""Career preparation content for seekers: skill roadmap and interview questions (docs/DECISIONS.md D21).

Any published, unexpired job; same seeker checks as job recommendation (AI consent at
RECO_MIN_CONSENT_VERSION or later, newest CV confirmed). Gaps are computed in code from the job's public
information and the masked CV text, never from the company's scores. Results are cached per seeker × job ×
CV version × kind × PROMPT_VERSION × method in `career_contents`.

AI_MODE=rules: the template, cached. AI_MODE=llm: a cached LLM result if any; otherwise a short transaction
claims a lease in `career_llm_leases` within CAREER_DAILY_LLM_GENERATIONS per day (KST), releases the row lock
before calling the LLM, then stores the result and deletes the lease in a second short transaction. Over the
limit, or when the LLM fails, the template is returned and not cached.
"""
import logging
import secrets
import time
from collections.abc import Callable
from datetime import UTC, datetime, timedelta
from typing import Any, TypeVar

from sqlalchemy import delete, func, select
from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from sqlalchemy.orm import Session

from ai.career.gaps import Gap, find_gaps
from ai.career.interview import MAX_QUESTIONS, CriterionInfo, Question, interview_rules, make_questions
from ai.career.roadmap import Step, make_roadmap, roadmap_rules
from ai.guardrails.blocklist import Blocklist, load_blocklist
from ai.parsing.extract import PROMPT_VERSION
from app.core.config import settings
from app.core.errors import AppError
from app.core.time import kst_day_start_utc, kst_today
from app.models import CareerContent, CareerLlmLease, CvProfile, CvReview, JobPosting, User
from app.models.career import CareerContentKind
from app.models.job import JobStatus
from app.schemas.career import InterviewOut, RoadmapOut
from app.services import ai_runtime, criteria_service, recommendation_service

log = logging.getLogger(__name__)
T = TypeVar("T")

NO_GAP_TEXTS = {
    "en": "You have every skill and certificate this job asks for.",
    "ko": "이 공고가 요구하는 기술과 자격증을 모두 갖추고 있습니다.",
    "vi": "Bạn đã có mọi kỹ năng và chứng chỉ mà công việc này yêu cầu.",
}
NO_GAP_MESSAGE = NO_GAP_TEXTS["en"]


def _open_job(db: Session, job_id: int) -> JobPosting:
    job = db.get(JobPosting, job_id)
    if job is None or job.status != JobStatus.PUBLISHED or (job.deadline is not None and job.deadline < kst_today()):
        raise AppError(404, "JOB_NOT_FOUND", "Job not found.")
    return job


def _cached(db: Session, seeker_id: int, job_id: int, cv_id: int, kind: str, llm_mode: bool, language: str) -> CareerContent | None:
    q = select(CareerContent).where(
        CareerContent.language == language,
        CareerContent.seeker_id == seeker_id,
        CareerContent.job_id == job_id,
        CareerContent.cv_profile_id == cv_id,
        CareerContent.kind == kind,
        CareerContent.prompt_version == PROMPT_VERSION,
        CareerContent.method.like("llm:%") if llm_mode else CareerContent.method == "rules",
    )
    return db.scalars(q.order_by(CareerContent.created_at.desc(), CareerContent.id.desc())).first()


def llm_generations_today(db: Session, seeker_id: int) -> int:
    """New LLM generations today (KST) counted against CAREER_DAILY_LLM_GENERATIONS: roadmaps, interview
    questions and CV reviews (D25) share the limit."""
    start = kst_day_start_utc()
    career = db.scalar(
        select(func.count())
        .select_from(CareerContent)
        .where(CareerContent.seeker_id == seeker_id, CareerContent.method.like("llm:%"), CareerContent.created_at >= start)
    )
    reviews = db.scalar(
        select(func.count())
        .select_from(CvReview)
        .where(CvReview.seeker_id == seeker_id, CvReview.method.like("llm:%"), CvReview.created_at >= start)
    )
    return career + reviews


def _store(db: Session, seeker_id: int, job_id: int, cv_id: int, kind: str, method: str, content: dict, language: str) -> None:
    try:
        with db.begin_nested():
            db.add(
                CareerContent(
                    seeker_id=seeker_id,
                    job_id=job_id,
                    cv_profile_id=cv_id,
                    kind=kind,
                    language=language,
                    prompt_version=PROMPT_VERSION,
                    method=method,
                    content=content,
                    created_at=datetime.now(UTC),
                )
            )
    except IntegrityError:
        pass  # an identical result was stored by a concurrent request


def _context(db: Session, job: JobPosting, profile: CvProfile) -> tuple[list[str], str, str]:
    """(criteria lines, JD text, masked CV text); criteria without weights, blocked ones left out."""
    criteria = [f"{c.name} ({c.category}): {c.description}".strip() for c in criteria_service.load_for_scoring(db, job.id).items]
    return criteria, f"{job.title}\n{job.description}", profile.document.masked_text


# ── Roadmap ──


def _roadmap_content(gaps: list[Gap], steps: list[Step]) -> dict:
    return {
        "gaps": [{"name": g.name, "kind": g.kind} for g in gaps],
        "steps": [
            {
                "order": s.order,
                "skill": s.skill,
                "kind": s.kind,
                "goal": s.goal,
                "activities": list(s.activities),
                "resources": [{"title": r.title, "url": r.url} for r in s.resources],
            }
            for s in steps
        ],
    }


def _active_leases_count(db: Session, seeker_id: int, now: datetime) -> int:
    return int(
        db.scalar(
            select(func.count())
            .select_from(CareerLlmLease)
            .where(CareerLlmLease.seeker_id == seeker_id, CareerLlmLease.lease_until > now)
        )
        or 0
    )


def claim_llm_lease(
    db: Session,
    seeker_id: int,
    resource_key: str,
    check_cached: Callable[[], T | None],
    *,
    lease_seconds: int | None = None,
) -> tuple[str, Any]:
    """T1 (short transaction): serialize quota check and lease insert under a brief User lock, then commit before any LLM call."""
    ttl = settings.CAREER_LLM_LEASE_SECONDS if lease_seconds is None else lease_seconds
    now = datetime.now(UTC)
    db.execute(select(User.id).where(User.id == seeker_id).with_for_update())
    db.execute(delete(CareerLlmLease).where(CareerLlmLease.lease_until <= now))
    if (hit := check_cached()) is not None:
        db.commit()
        return "cached", hit
    existing = db.scalar(
        select(CareerLlmLease.id).where(CareerLlmLease.resource_key == resource_key, CareerLlmLease.lease_until > now)
    )
    if existing is not None:
        db.commit()
        return "busy", None
    if llm_generations_today(db, seeker_id) + _active_leases_count(db, seeker_id, now) >= settings.CAREER_DAILY_LLM_GENERATIONS:
        db.commit()
        return "limited", None
    token = secrets.token_hex(16)
    lease = CareerLlmLease(
        seeker_id=seeker_id,
        resource_key=resource_key,
        lease_token=token,
        lease_until=now + timedelta(seconds=ttl),
        created_at=now,
    )
    try:
        with db.begin_nested():
            db.add(lease)
    except IntegrityError:
        db.rollback()
        return "busy", None
    db.commit()
    return "claimed", token


def release_llm_lease(db: Session, resource_key: str, lease_token: str) -> None:
    """Short cleanup transaction fenced by `lease_token`."""
    try:
        db.execute(
            delete(CareerLlmLease).where(
                CareerLlmLease.resource_key == resource_key,
                CareerLlmLease.lease_token == lease_token,
            )
        )
        db.commit()
    except SQLAlchemyError as error:
        db.rollback()
        log.warning("career LLM lease release failed (%s)", type(error).__name__)


def wait_for_lease_result(
    db: Session,
    resource_key: str,
    check_cached: Callable[[], T | None],
    *,
    max_wait_seconds: float | None = None,
) -> tuple[str, T | None]:
    """Wait outside any transaction for another worker's lease on `resource_key` to finish."""
    limit = min(30.0, float(settings.CAREER_LLM_LEASE_SECONDS)) if max_wait_seconds is None else max_wait_seconds
    deadline = time.monotonic() + limit
    while time.monotonic() < deadline:
        if (hit := check_cached()) is not None:
            db.rollback()
            return "cached", hit
        now = datetime.now(UTC)
        active = db.scalar(
            select(CareerLlmLease.id).where(CareerLlmLease.resource_key == resource_key, CareerLlmLease.lease_until > now)
        )
        db.rollback()
        if active is None:
            if (hit := check_cached()) is not None:
                db.rollback()
                return "cached", hit
            db.rollback()
            return "released", None
        time.sleep(0.05)
    db.rollback()
    return "timeout", None


def _serve(
    db: Session,
    user: User,
    job: JobPosting,
    profile: CvProfile,
    kind: str,
    rules_content: Callable[[], dict],
    llm_content: Callable[[], tuple[dict, str]],
    language: str,
) -> tuple[dict, str, bool]:
    """(content, method, limited): the cache first; then the template (AI_MODE=rules, cached) or one LLM
    generation coordinated by a short-lived DB lease so no lock is held during the LLM call. One result per language (D119)."""
    seeker_id, job_id, profile_id = user.id, job.id, profile.id
    llm_mode = ai_runtime.mode() == "llm"
    if (hit := _cached(db, seeker_id, job_id, profile_id, kind, llm_mode, language)) is not None:
        return hit.content, hit.method, False
    if not llm_mode:
        content = rules_content()
        _store(db, seeker_id, job_id, profile_id, kind, "rules", content, language)
        db.commit()
        return content, "rules", False

    resource_key = f"career:{kind}:{seeker_id}:{job_id}:{profile_id}:{PROMPT_VERSION}:{language}"

    def check_cached() -> CareerContent | None:
        return _cached(db, seeker_id, job_id, profile_id, kind, True, language)

    db.rollback()
    status, payload = claim_llm_lease(db, seeker_id, resource_key, check_cached)
    if status == "busy":
        wait_status, wait_hit = wait_for_lease_result(db, resource_key, check_cached)
        if wait_status == "cached" and wait_hit is not None:
            return wait_hit.content, wait_hit.method, False
        if wait_status == "released":
            status, payload = claim_llm_lease(db, seeker_id, resource_key, check_cached)
        else:
            return rules_content(), "rules", False

    if status == "cached" and payload is not None:
        return payload.content, payload.method, False
    if status != "claimed":
        return rules_content(), "rules", status == "limited"

    token = payload
    released = False
    try:
        content, method = llm_content()
        if method != "rules":  # a template fallback after an LLM failure is not cached, so the next call retries
            _store(db, seeker_id, job_id, profile_id, kind, method, content, language)
        db.execute(
            delete(CareerLlmLease).where(
                CareerLlmLease.resource_key == resource_key,
                CareerLlmLease.lease_token == token,
            )
        )
        db.commit()
        released = True
        return content, method, False
    finally:
        if not released:
            db.rollback()
            release_llm_lease(db, resource_key, token)


def roadmap(db: Session, user: User, job_id: int) -> RoadmapOut:
    profile = recommendation_service.check_seeker(db, user)
    job = _open_job(db, job_id)
    job_title, job_description, language = job.title, job.description, user.locale
    criteria, _job_text, cv_text = _context(db, job, profile)
    skills = ai_runtime.skills()
    gaps = find_gaps(criteria, f"{job_title}\n{job_description}", cv_text, skills)
    if not gaps:
        # Nothing to learn: no LLM call, nothing cached, not counted
        return RoadmapOut(job_id=job_id, method="rules", gaps=[], steps=[], message=NO_GAP_TEXTS[language])
    resources = ai_runtime.resources()

    def llm_content() -> tuple[dict, str]:
        have = skills.find_in_text(cv_text)
        steps, method = make_roadmap(gaps, job_title, job_description, criteria, have, resources, ai_runtime.llm(), language)
        return _roadmap_content(gaps, steps), method

    content, method, limited = _serve(
        db,
        user,
        job,
        profile,
        CareerContentKind.ROADMAP,
        lambda: _roadmap_content(gaps, roadmap_rules(gaps, resources, language)),
        llm_content,
        language,
    )
    return RoadmapOut(job_id=job_id, method=method, limited=limited, **content)


# ── Interview questions ──


def interview_blocklists() -> list[Blocklist]:
    """The criteria guardrail first, then the interview blocklist (issue 30)."""
    return [criteria_service.blocklist(), load_blocklist(settings.INTERVIEW_BLOCKLIST_PATH)]


def _questions_content(questions: list[Question]) -> dict:
    return {
        "questions": [
            {
                "question": q.question,
                "criterion_id": q.criterion_id,
                "criterion_name": q.criterion_name,
                "kind": q.kind,
                "intent": q.intent,
                "answer_tips": list(q.answer_tips),
                "cv_quote": q.cv_quote,
            }
            for q in questions
        ]
    }


def interview_questions(db: Session, user: User, job_id: int) -> InterviewOut:
    profile = recommendation_service.check_seeker(db, user)
    job = _open_job(db, job_id)
    job_title, job_description, language = job.title, job.description, user.locale
    criteria = [
        CriterionInfo(c.id, c.name, c.category, c.description) for c in criteria_service.load_for_scoring(db, job.id).items
    ]
    masked_text = profile.document.masked_text
    blocklists = interview_blocklists()

    def llm_content() -> tuple[dict, str]:
        # Keep the D21 seeker text feature returning its legacy single-depth (level 2) bank, capped at MAX_QUESTIONS (10).
        questions, method = make_questions(
            job_title,
            job_description,
            criteria,
            masked_text,
            ai_runtime.embedder(),
            blocklists,
            ai_runtime.llm(),
            depths=(2,),
            fill_missing=False,
            max_questions=MAX_QUESTIONS,
            single_depth=2,
            language=language,
        )
        return _questions_content(questions), method

    content, method, limited = _serve(
        db,
        user,
        job,
        profile,
        CareerContentKind.INTERVIEW,
        lambda: _questions_content(interview_rules(criteria, blocklists, depths=(2,), max_questions=MAX_QUESTIONS, language=language)),
        llm_content,
        language,
    )
    return InterviewOut(job_id=job_id, method=method, limited=limited, **content)
