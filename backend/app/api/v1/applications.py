"""Applications and AI evaluation routes.

Applying queues the evaluation as a background task; the recruiter's list shows it as pending
until it is done. Status changes are recruiter actions only.
"""
import os
from typing import Annotated

from fastapi import APIRouter, BackgroundTasks, Query, Request, Response, status

from app.core.deps import CompanyUser, CurrentUser, DbSession
from app.core.errors import AppError
from app.core.params import Int32Path
from app.schemas.application import (
    ApplicantList,
    ApplicationCvSource,
    ApplicationOut,
    ApplicationStatusT,
    EvaluationOut,
    EvaluationStatusT,
    StatusUpdate,
)
from app.schemas.gate import GateStatusT
from app.schemas.verification import VerificationOut
from app.services import application_service as svc
from app.services import evaluation_service, verification_service
from app.services import ai_runtime, job_service, research_llm_demo as research

router = APIRouter(tags=["applications"])


@router.post(
    "/jobs/{job_id}/applications",
    response_model=ApplicationOut,
    status_code=status.HTTP_201_CREATED,
    summary="Apply with the latest confirmed CV; the AI evaluation runs in the background",
)
def apply(job_id: Int32Path, background: BackgroundTasks, db: DbSession, user: CurrentUser):
    app, ev, token = svc.apply(db, user, job_id)
    if token is not None:
        evaluation_service.queue(background, db, ev.id, token)
    return svc.to_out(db, app)


@router.get("/applications/mine", response_model=list[ApplicationOut], summary="The seeker's own applications")
def my_applications(db: DbSession, user: CurrentUser):
    return [svc.to_out(db, a) for a in svc.list_mine(db, user)]


@router.get(
    "/jobs/{job_id}/applications",
    response_model=ApplicantList,
    summary="Applicants ranked by Fit (recruiter only; Fit uses the current weights), with optional quick filters",
)
def list_applicants(
    job_id: Int32Path,
    db: DbSession,
    user: CompanyUser,
    status_: Annotated[list[ApplicationStatusT] | None, Query(alias="status", description="Repeatable")] = None,
    min_fit: Annotated[float | None, Query(ge=0, le=100, description="Leaves out applicants without a Fit")] = None,
    evaluation_status: Annotated[EvaluationStatusT | None, Query()] = None,
    required_gate: Annotated[
        GateStatusT | None, Query(description="Required criteria gate (D50); a filter only, never a ranking or status change")
    ] = None,
    limit: Annotated[int | None, Query(ge=1, le=200, description="Page size; omitted: every applicant")] = None,
    offset: Annotated[int, Query(ge=0)] = 0,
):
    return svc.ranked(db, user, job_id, status_, min_fit, evaluation_status, required_gate, limit, offset)


@router.get(
    "/applications/{application_id}/cv-source",
    response_model=ApplicationCvSource,
    summary="Masked extracted text from the CV version attached to this application (owner only)",
)
def get_cv_source(application_id: Int32Path, db: DbSession, user: CompanyUser, response: Response):
    application = svc.get_owned(db, user, application_id)
    response.headers["Cache-Control"] = "no-store"
    return ApplicationCvSource(
        application_id=application.id,
        job_id=application.job_id,
        text=application.cv_profile.document.masked_text or "",
    )


@router.get(
    "/applications/{application_id}/evaluation",
    response_model=EvaluationOut,
    summary="Per-criterion score, reason and evidence (recruiter only)",
)
def get_evaluation(application_id: Int32Path, db: DbSession, user: CompanyUser):
    return svc.evaluation(db, user, application_id)


@router.post(
    "/applications/{application_id}/evaluation/retry",
    response_model=EvaluationOut,
    summary="Re-run a failed evaluation, or a pending one queued over EVALUATION_STALE_MINUTES ago (409 while running)",
)
def retry_evaluation(application_id: Int32Path, background: BackgroundTasks, db: DbSession, user: CompanyUser):
    ev, token = svc.retry(db, user, application_id)
    evaluation_service.queue(background, db, ev.id, token)
    return svc.evaluation(db, user, application_id)

@router.post(
    "/applications/{application_id}/verification-questions",
    response_model=VerificationOut,
    summary="Up to three CV-grounded questions for the recruiter's interview",
)
def recruiter_verification_questions(application_id: Int32Path, db: DbSession, user: CompanyUser):
    return verification_service.generate(db, user, application_id)


@router.put("/applications/{application_id}/status", response_model=ApplicationOut, summary="Recruiter changes the status")
def set_status(application_id: Int32Path, body: StatusUpdate, db: DbSession, user: CompanyUser):
    return svc.to_out(db, svc.set_status(db, user, application_id, body.status))


def _local_research(request: Request, db: DbSession, user: CompanyUser, job_id: int):
    # Off by default; bind both the backend and Vite to loopback for this local case.
    if os.getenv("CAREERSYNC_RESEARCH_UI") != "1" or request.client is None or request.client.host not in ("127.0.0.1", "::1"):
        raise AppError(404, "RESEARCH_DISABLED", "Local research mode is disabled.")
    job_service.get_owned_job(db, job_id, user)
    try:
        return research.load_bundle()
    except (OSError, KeyError, ValueError):
        raise AppError(503, "RESEARCH_BUNDLE_INVALID", "Check the private research bundle path and hash.") from None


@router.get("/jobs/{job_id}/research-llm", summary="Read-only local research case (not application scores)")
def get_research_llm(job_id: Int32Path, request: Request, response: Response, db: DbSession, user: CompanyUser):
    bundle = _local_research(request, db, user, job_id)
    response.headers["Cache-Control"] = "no-store"
    try:
        return research.state(bundle, (user.id, job_id))
    except (ValueError, KeyError, TypeError):
        raise AppError(503, "RESEARCH_DATA_INVALID", "Recorded research data failed validation.") from None


@router.post("/jobs/{job_id}/research-llm/{candidate_id}", summary="Explicit paid research run; fixed fictional CV only")
def run_research_llm(job_id: Int32Path, candidate_id: str, body: research.LiveRequest,
                     request: Request, response: Response, db: DbSession, user: CompanyUser):
    bundle = _local_research(request, db, user, job_id)
    response.headers["Cache-Control"] = "no-store"
    if not research.live_allowed() or candidate_id not in research.IDS:
        raise AppError(403, "RESEARCH_LIVE_DISABLED", "Live research is disabled or the ID is invalid.")
    # LiveRequest requires confirmed=true; a failure never substitutes a different scorer.
    try:
        return research.evaluate_once(bundle, (user.id, job_id), candidate_id, ai_runtime.llm())
    except ValueError:
        raise AppError(409, "RESEARCH_RUN_REVIEW", "Check the model, effort, output or prior attempt before retrying.") from None
    except Exception:
        raise AppError(502, "RESEARCH_LLM_FAILED", "LLM call failed. No fallback or automatic retry; inspect API balance and settings.") from None
