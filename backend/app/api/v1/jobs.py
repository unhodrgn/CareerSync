"""Job posting routes."""
from typing import Annotated, Literal

from fastapi import APIRouter, Query, Response, UploadFile, status
from fastapi.concurrency import run_in_threadpool

from app.core.deps import CompanyUser, DbSession, OptionalUser
from app.models import JobPosting
from app.schemas.job import EmploymentType, JobCreate, JobListItem, JobOut, JobPage, JobUpdate
from app.schemas.cv import CriteriaPreviewIn, CriteriaPreviewOut, JdAnalysisOut, JdDraftIn, JdDraftOut, PosterTextOut
from app.core.config import settings
from app.core.params import Int32Path
from app.core.time import kst_today
from app.services import jd_service, job_service, poster_service, rate_limit_service

router = APIRouter(prefix="/jobs", tags=["jobs"])


def _expired(job: JobPosting) -> bool:
    return job.deadline is not None and job.deadline < kst_today()


def _out(job: JobPosting, applicant_count: int = 0) -> JobOut:
    return JobOut(
        id=job.id,
        company_id=job.company_id,
        company_name=job.company.name,
        title=job.title,
        description=job.description,
        employment_type=job.employment_type,
        min_experience_years=job.min_experience_years,
        location=job.location,
        salary_note=job.salary_note,
        language=job.language,
        deadline=job.deadline,
        expired=_expired(job),
        status=job.status,
        criteria_count=len(job.criteria),
        applicant_count=applicant_count,
        published_at=job.published_at,
        closed_at=job.closed_at,
        created_at=job.created_at,
        updated_at=job.updated_at,
    )


def _items(db, jobs: list[JobPosting]) -> list[JobListItem]:
    job_ids = [j.id for j in jobs]
    counts = job_service.criteria_counts(db, job_ids)
    app_counts = job_service.applicant_counts(db, job_ids)
    return [
        JobListItem(
            id=j.id,
            company_id=j.company_id,
            company_name=j.company.name,
            title=j.title,
            employment_type=j.employment_type,
            min_experience_years=j.min_experience_years,
            location=j.location,
            deadline=j.deadline,
            status=j.status,
            expired=_expired(j),
            criteria_count=counts.get(j.id, 0),
            applicant_count=app_counts.get(j.id, 0),
            published_at=j.published_at,
        )
        for j in jobs
    ]


@router.post("", response_model=JobOut, status_code=status.HTTP_201_CREATED, summary="Create a draft job")
def create_job(body: JobCreate, db: DbSession, user: CompanyUser):
    return _out(job_service.create(db, user, body))


@router.get("", response_model=JobPage, summary="Published jobs, newest first (deadline not passed); no login needed")
def list_jobs(
    db: DbSession,
    user: OptionalUser,
    q: Annotated[str | None, Query(max_length=100, description="Search in title, description and company name")] = None,
    limit: Annotated[int, Query(ge=1, le=100)] = 20,
    offset: Annotated[int, Query(ge=0)] = 0,
    location: Annotated[str | None, Query(max_length=100, description="Exact location, one of `locations`")] = None,
    employment_type: Annotated[EmploymentType | None, Query()] = None,
    experience: Annotated[Literal["entry", "experienced"] | None, Query(description="entry: no minimum experience")] = None,
):
    jobs, total = job_service.list_public(db, q, limit, offset, location, employment_type, experience)
    return JobPage(items=_items(db, jobs), total=total, limit=limit, offset=offset, locations=job_service.public_locations(db))


# Declared before /{job_id} so "mine" is not parsed as an id
@router.get("/mine", response_model=list[JobListItem], summary="Own company's jobs in every status")
def list_my_jobs(db: DbSession, user: CompanyUser):
    return _items(db, job_service.list_mine(db, user))

@router.post("/criteria-preview", response_model=CriteriaPreviewOut, summary="Suggest criteria from unsaved job or project text (not persisted)")
def preview_criteria(body: CriteriaPreviewIn, db: DbSession, user: CompanyUser):
    return jd_service.preview(db, body, user.company_id, user.locale)


@router.post("/poster-text", response_model=PosterTextOut, summary="Extract editable Korean/English text from a hiring poster")
async def poster_text(file: UploadFile, db: DbSession, user: CompanyUser):
    await run_in_threadpool(
        rate_limit_service.check, db, key=f"jobs:poster:{user.company_id}", limit=settings.POSTER_OCR_RATE_LIMIT, window_seconds=600
    )
    image = await file.read(poster_service.MAX_IMAGE_BYTES + 1)
    text = await run_in_threadpool(poster_service.extract_text, image, file.content_type)
    return PosterTextOut(text=text)


@router.get("/{job_id}", response_model=JobOut, summary="Job detail; no login needed (guests: published, unexpired; owner also sees drafts and closed jobs)")
def get_job(job_id: Int32Path, db: DbSession, user: OptionalUser):
    job = job_service.get_visible_job(db, job_id, user)
    return _out(job, job_service.applicant_counts(db, [job.id]).get(job.id, 0))


@router.patch("/{job_id}", response_model=JobOut, summary="Edit a job (after publish: deadline, location, salary only)")
def update_job(job_id: Int32Path, body: JobUpdate, db: DbSession, user: CompanyUser):
    job = job_service.get_owned_job(db, job_id, user)
    updated = job_service.update(db, job, body)
    return _out(updated, job_service.applicant_counts(db, [updated.id]).get(updated.id, 0))


@router.delete("/{job_id}", status_code=status.HTTP_204_NO_CONTENT, summary="Delete a draft job")
def delete_job(job_id: Int32Path, db: DbSession, user: CompanyUser):
    job_service.delete(db, job_service.get_owned_job(db, job_id, user))
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/{job_id}/publish", response_model=JobOut, summary="Publish a draft (needs a JD and a valid criteria set)")
def publish_job(job_id: Int32Path, db: DbSession, user: CompanyUser):
    job = job_service.get_owned_job(db, job_id, user)
    published = job_service.publish(db, job)
    return _out(published, job_service.applicant_counts(db, [published.id]).get(published.id, 0))


@router.post("/{job_id}/close", response_model=JobOut, summary="Close a published job (final)")
def close_job(job_id: Int32Path, db: DbSession, user: CompanyUser):
    job = job_service.get_owned_job(db, job_id, user)
    closed = job_service.close(db, job)
    return _out(closed, job_service.applicant_counts(db, [closed.id]).get(closed.id, 0))


@router.post("/{job_id}/analyze", response_model=JdAnalysisOut, summary="AI parses the JD; stores LLM requirement snapshot, not criteria")
def analyze_job(job_id: Int32Path, db: DbSession, user: CompanyUser):
    return jd_service.analyze(db, user, job_id)


@router.post(
    "/{job_id}/jd-draft",
    response_model=JdDraftOut,
    summary="AI drafts a JD for an own draft job (not saved; pay, contacts and blocked sentences are dropped)",
)
def draft_jd(job_id: Int32Path, body: JdDraftIn, db: DbSession, user: CompanyUser):
    return jd_service.draft(db, user, job_id, body)
