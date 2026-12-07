"""Applications: apply, the recruiter's ranked list, per-criterion evaluation, status changes.

Status changes are recruiter actions only; the AI never accepts or rejects anyone (CLAUDE.md AI rule 5).
"""
from dataclasses import asdict
from datetime import UTC, datetime, timedelta

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, selectinload

from ai.parsing.extract import verified_experience
from ai.scoring.fit import RankItem, rank, summary_comment
from ai.scoring.scorers import verified_direct_skill_trace
from ai.scoring.types import Criterion, CriterionResult
from app.core.errors import AppError
from app.core.time import KST, as_utc, kst_today, kst_ym
from app.models import Application, Evaluation, JobPosting, User
from app.models.application import EvaluationStatus
from app.models.job import JobStatus
from app.schemas.application import (
    ApplicantList,
    ApplicantRow,
    ApplicationOut,
    CriterionBrief,
    CriterionEvaluation,
    DirectSkillBasis,
    EvaluationOut,
    ExcludedBrief,
    ScoreBrief,
)
from app.schemas.company import (
    CompanyJobSummary,
    CompanyOverviewOut,
    CompanyStageCounts,
    RecentApplicationSummary,
    WeeklyApplicationBucket,
)
from app.services import ai_runtime, criteria_service, cv_service, evaluation_service, gate_service, job_service

STRONG_FIT_THRESHOLD = 75.0


def _not_found() -> AppError:
    return AppError(404, "APPLICATION_NOT_FOUND", "Application not found.")


def _evaluation(db: Session, app: Application) -> Evaluation | None:
    return db.scalars(
        select(Evaluation).where(Evaluation.job_id == app.job_id, Evaluation.cv_profile_id == app.cv_profile_id)
    ).first()


def to_out(db: Session, app: Application) -> ApplicationOut:
    job = db.get(JobPosting, app.job_id)
    ev = _evaluation(db, app)
    return ApplicationOut(
        id=app.id,
        job_id=job.id,
        job_title=job.title,
        company_name=job.company.name,
        status=app.status,
        evaluation_status=ev.status if ev else None,
        created_at=app.created_at,
    )


# ── Seeker ──


def _already_applied(db: Session, job_id: int, seeker_id: int) -> bool:
    return db.scalars(select(Application.id).where(Application.job_id == job_id, Application.seeker_id == seeker_id)).first() is not None


def _already_applied_error() -> AppError:
    return AppError(409, "ALREADY_APPLIED", "You already applied to this job.")


def apply(db: Session, user: User, job_id: int) -> tuple[Application, Evaluation, datetime | None]:
    """The application, its evaluation, and the queue token when scoring must start (None if a run
    already owns the evaluation or it is done)."""
    if user.role != "seeker":
        raise AppError(403, "SEEKER_ONLY", "Only job seeker accounts can apply.")
    job = job_service.get_published_job(db, job_id)
    if job.deadline is not None and job.deadline < kst_today():
        raise AppError(409, "JOB_EXPIRED", "This job is closed.")
    if user.consent_ai_at is None:
        raise AppError(409, "AI_CONSENT_REQUIRED", "You can apply after consenting to AI analysis.")
    try:
        profile = cv_service.latest_confirmed(db, user)
    except AppError:
        profile = None
    if profile is None:
        raise AppError(409, "CV_NOT_CONFIRMED", "You can apply after confirming (saving) your CV analysis.")
    if _already_applied(db, job.id, user.id):
        raise _already_applied_error()
    app = Application(job_id=job.id, seeker_id=user.id, cv_profile_id=profile.id)
    db.add(app)
    try:
        db.flush()
    except IntegrityError:
        # A concurrent request by the same seeker applied first (uq_applications_job_seeker)
        db.rollback()
        raise _already_applied_error() from None
    ev = evaluation_service.ensure(db, job.id, profile.id)
    token = evaluation_service.claim(db, ev, reset_attempts=True)
    db.commit()
    db.refresh(app)
    return app, ev, token


def list_mine(db: Session, user: User) -> list[Application]:
    return list(db.scalars(select(Application).where(Application.seeker_id == user.id).order_by(Application.id.desc())))


# ── Recruiter ──


def get_owned(db: Session, user: User, application_id: int) -> Application:
    app = db.get(Application, application_id)
    if app is None:
        raise _not_found()
    try:
        job_service.get_owned_job(db, app.job_id, user)
    except AppError:
        raise _not_found() from None
    return app


def ranked(
    db: Session,
    user: User,
    job_id: int,
    statuses: list[str] | None = None,
    min_fit: float | None = None,
    evaluation_status: str | None = None,
    required_gate: str | None = None,
    limit: int | None = None,
    offset: int = 0,
) -> ApplicantList:
    """Applicants ranked by Fit. Quick filters (D22) apply after ranking, so a rank is the same with or
    without them; `min_fit` leaves out applicants without a Fit (pending or failed evaluation).

    Every row carries the required criteria gate (D50) as a label. It never removes, re-ranks or changes an
    applicant (AI rule 5); `required_gate` (PASS / FAIL / REVIEW) is only an optional quick filter."""
    job = job_service.get_owned_job(db, job_id, user)
    loaded = criteria_service.load_for_scoring(db, job.id)
    weights = {c.id: c.effective_weight for c in loaded.items}
    apps = list(db.scalars(
        select(Application)
        .where(Application.job_id == job.id)
        .options(selectinload(Application.seeker), selectinload(Application.cv_profile).options(*cv_service.PROFILE_LOAD))
    ))
    evs = {
        e.cv_profile_id: e
        for e in db.scalars(
            select(Evaluation)
            .where(Evaluation.job_id == job.id, Evaluation.cv_profile_id.in_([a.cv_profile_id for a in apps]))
            .options(selectinload(Evaluation.scores))
        )
    } if apps else {}
    today = kst_ym()
    rows, rank_items = {}, []
    for a in apps:
        ev = evs.get(a.cv_profile_id)
        fit, strong = evaluation_service.fit_of(ev, weights)
        profile = cv_service.to_profile_data(a.cv_profile)
        gate = gate_service.compute(a.cv_profile, job.min_experience_years, profile, today, job.language)
        rows[a.id] = ApplicantRow(
            application_id=a.id,
            rank=None,
            name=a.seeker.display_name or "(No name)",
            email=a.seeker.email,
            status=a.status,
            applied_at=a.created_at,
            # Shown to the company: read from the CV text like the scorer, not the seeker-edited dates
            experience_months=verified_experience(a.cv_profile.document.masked_text, profile.experiences, today)[0],
            evaluation_status=ev.status if ev else EvaluationStatus.PENDING,
            fit=fit,
            strong_count=strong,
            scores=[ScoreBrief(criterion_id=s.job_criteria_id, score=s.score) for s in ev.scores if s.job_criteria_id in weights]
            if fit is not None
            else [],
            required_gate=gate_service.to_out(gate),
        )
        if fit is not None:
            rank_items.append(RankItem(a.id, fit, strong, a.created_at.timestamp()))
    ordered = []
    for i, item in enumerate(rank(rank_items), start=1):
        rows[item.key].rank = i
        ordered.append(rows[item.key])
    # Pending and failed evaluations after the ranked ones, oldest application first
    ordered += sorted((r for r in rows.values() if r.rank is None), key=lambda r: r.applied_at)
    total = len(ordered)
    pending = sum(r.evaluation_status == EvaluationStatus.PENDING for r in ordered)
    if statuses:
        ordered = [r for r in ordered if r.status in statuses]
    if evaluation_status:
        ordered = [r for r in ordered if r.evaluation_status == evaluation_status]
    if min_fit is not None:
        ordered = [r for r in ordered if r.fit is not None and r.fit >= min_fit]
    if required_gate:
        ordered = [r for r in ordered if r.required_gate is not None and r.required_gate.status == required_gate]
    return ApplicantList(
        job_id=job.id,
        job_title=job.title,
        criteria=[CriterionBrief(id=c.id, name=c.name, category=c.category, weight=round(c.effective_weight, 1)) for c in loaded.items],
        excluded_criteria=[ExcludedBrief(id=x.id, name=x.name) for x in loaded.excluded],
        total_count=total,
        filtered_count=len(ordered),
        pending_count=pending,
        limit=limit,
        offset=offset,
        # Paged after ranking and filtering, so ranks and counts do not depend on the page
        items=ordered[offset : offset + limit] if limit else ordered[offset:],
    )


def evaluation(db: Session, user: User, application_id: int) -> EvaluationOut:
    app = get_owned(db, user, application_id)
    loaded = criteria_service.load_for_scoring(db, app.job_id)
    weights = {c.id: c.effective_weight for c in loaded.items}
    language = db.get(JobPosting, app.job_id).language  # the reasons and the summary are in the job's language (D119)
    ev = _evaluation(db, app)
    fit, _ = evaluation_service.fit_of(ev, weights)
    total_weight = sum(weights.values())
    by_id = {s.job_criteria_id: s for s in ev.scores} if ev else {}
    skills = ai_runtime.skills() if ev and ev.status == EvaluationStatus.DONE else None
    items = []
    for c in loaded.items:
        s = by_id.get(c.id)
        if s is None:
            continue
        trace = None
        if ev and skills and ev.skills_version == skills.version and s.method == "rule:skill":
            trace = verified_direct_skill_trace(
                Criterion(c.id, c.name, c.description, c.category, c.effective_weight),
                app.cv_profile.document.masked_text,
                skills,
                CriterionResult(c.id, s.score, s.level, s.reason, tuple(s.evidence or ()), s.method),
                language,
            )
        items.append(
            CriterionEvaluation(
                criterion_id=c.id,
                name=c.name,
                description=c.description,
                category=c.category,
                weight=round(c.effective_weight, 1),
                score=s.score,
                level=s.level,
                reason=s.reason,
                evidence=list(s.evidence or []),
                method=s.method,
                direct_skill_basis=DirectSkillBasis(**asdict(trace)) if trace else None,
                fit_contribution=c.effective_weight * s.score / total_weight if fit is not None and total_weight else None,
            )
        )
    summary = (
        summary_comment({c.id: c.name for c in loaded.items}, {i.criterion_id: i.score for i in items}, weights, language)
        if fit is not None
        else ""
    )
    return EvaluationOut(
        application_id=app.id,
        job_id=app.job_id,
        name=app.seeker.display_name or "(No name)",
        status=ev.status if ev else EvaluationStatus.PENDING,
        error=ev.error if ev else "",
        fit=fit,
        summary=summary,
        items=items,
        excluded_criteria=[ExcludedBrief(id=x.id, name=x.name) for x in loaded.excluded],
        llm_model=ev.llm_model if ev else "",
        embedding_model=ev.embedding_model if ev else "",
        prompt_version=ev.prompt_version if ev else "",
        finished_at=ev.finished_at if ev else None,
        required_gate=gate_service.to_out(
            gate_service.compute(app.cv_profile, db.get(JobPosting, app.job_id).min_experience_years, language=language)
        ),
    )


def set_status(db: Session, user: User, application_id: int, status: str) -> Application:
    app = get_owned(db, user, application_id)
    app.status = status
    app.status_updated_at = datetime.now(UTC)
    db.commit()
    db.refresh(app)
    return app


def retry(db: Session, user: User, application_id: int) -> tuple[Evaluation, datetime]:
    """Re-queue a failed or stale pending evaluation; returns it with the queue token.
    409 when it is done or a run still owns it (issue 2)."""
    app = get_owned(db, user, application_id)
    if app.seeker.consent_ai_at is None:
        raise AppError(409, "AI_CONSENT_WITHDRAWN", "The applicant withdrew AI analysis consent, so the analysis cannot be rerun.")
    ev = evaluation_service.ensure(db, app.job_id, app.cv_profile_id)
    token = evaluation_service.claim(db, ev, reset_attempts=True)
    if token is None:
        db.rollback()
        db.refresh(ev)
        if ev.status == EvaluationStatus.DONE:
            raise AppError(409, "EVALUATION_DONE", "This evaluation is already complete.")
        raise AppError(409, "EVALUATION_IN_PROGRESS", "The evaluation is in progress. Please try again shortly.")
    db.commit()
    return ev, token


def company_overview(db: Session, user: User) -> CompanyOverviewOut:
    """Single-request recruiter dashboard overview across all of the company's jobs."""
    jobs = job_service.list_mine(db, user)
    job_ids = [j.id for j in jobs]
    crit_counts = job_service.criteria_counts(db, job_ids)
    jobs_by_id = {j.id: j for j in jobs}

    apps = (
        list(
            db.scalars(
                select(Application)
                .options(selectinload(Application.seeker))
                .where(Application.job_id.in_(job_ids))
                .order_by(Application.created_at.desc(), Application.id.desc())
            )
        )
        if job_ids
        else []
    )

    apps_job_ids = sorted({a.job_id for a in apps})
    cv_ids = sorted({a.cv_profile_id for a in apps})
    evs: dict[tuple[int, int], Evaluation] = {}
    if apps_job_ids and cv_ids:
        for ev in db.scalars(
            select(Evaluation)
            .options(selectinload(Evaluation.scores))
            .where(Evaluation.job_id.in_(apps_job_ids), Evaluation.cv_profile_id.in_(cv_ids))
        ):
            evs[(ev.job_id, ev.cv_profile_id)] = ev

    weights_by_job: dict[int, dict[int, float]] = {}
    for jid in apps_job_ids:
        loaded = criteria_service.load_for_scoring(db, jid)
        weights_by_job[jid] = {c.id: c.effective_weight for c in loaded.items}

    app_counts: dict[int, int] = {}
    stage_counts: dict[str, int] = {
        "submitted": 0,
        "reviewing": 0,
        "interview": 0,
        "on_hold": 0,
        "passed": 0,
        "rejected": 0,
    }
    strong_fit_count = 0
    pending_evaluations = 0

    today = kst_today()
    week_starts = [today - timedelta(days=i * 7 + 6) for i in range(5, -1, -1)]
    week_totals = [0] * len(week_starts)
    recent: list[RecentApplicationSummary] = []

    for a in apps:
        app_counts[a.job_id] = app_counts.get(a.job_id, 0) + 1
        if a.status in stage_counts:
            stage_counts[a.status] += 1

        ev = evs.get((a.job_id, a.cv_profile_id))
        ev_status = ev.status if ev else EvaluationStatus.PENDING
        if ev_status == EvaluationStatus.PENDING:
            pending_evaluations += 1
        fit, _ = evaluation_service.fit_of(ev, weights_by_job.get(a.job_id, {}))
        if fit is not None and fit >= STRONG_FIT_THRESHOLD:
            strong_fit_count += 1

        applied_day = as_utc(a.created_at).astimezone(KST).date()
        for idx in range(len(week_starts) - 1, -1, -1):
            if applied_day >= week_starts[idx]:
                week_totals[idx] += 1
                break

        if len(recent) < 6:
            job = jobs_by_id[a.job_id]
            recent.append(
                RecentApplicationSummary(
                    application_id=a.id,
                    job_id=a.job_id,
                    job_title=job.title,
                    name=a.seeker.display_name or "(No name)",
                    status=a.status,
                    evaluation_status=ev_status,
                    fit=fit,
                    applied_at=a.created_at,
                )
            )

    job_summaries = [
        CompanyJobSummary(
            id=j.id,
            company_id=j.company_id,
            company_name=j.company.name,
            title=j.title,
            employment_type=j.employment_type,
            min_experience_years=j.min_experience_years,
            location=j.location,
            deadline=j.deadline,
            status=j.status,
            expired=j.deadline is not None and j.deadline < today,
            criteria_count=crit_counts.get(j.id, 0),
            published_at=j.published_at,
            applicant_count=app_counts.get(j.id, 0),
        )
        for j in jobs
    ]

    published_count = sum(1 for j in jobs if j.status == JobStatus.PUBLISHED)
    draft_count = sum(1 for j in jobs if j.status == JobStatus.DRAFT)
    closed_count = sum(1 for j in jobs if j.status == JobStatus.CLOSED)

    return CompanyOverviewOut(
        jobs=job_summaries,
        published_count=published_count,
        draft_count=draft_count,
        closed_count=closed_count,
        active_pipeline_count=published_count + closed_count,
        total_applicants=len(apps),
        strong_fit_count=strong_fit_count,
        pending_evaluations=pending_evaluations,
        stage_counts=CompanyStageCounts(**stage_counts),
        weekly_counts=[WeeklyApplicationBucket(start_date=d, count=c) for d, c in zip(week_starts, week_totals)],
        recent_applications=recent,
    )
