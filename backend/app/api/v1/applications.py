"""Applications and AI evaluation routes.

Applying queues the evaluation as a background task; the recruiter's list shows it as pending
until it is done. Status changes are recruiter actions only.
"""
from typing import Annotated

from fastapi import APIRouter, BackgroundTasks, Query, Response, status

from app.core.deps import CompanyUser, CurrentUser, DbSession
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
):
    return svc.ranked(db, user, job_id, status_, min_fit, evaluation_status, required_gate)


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
