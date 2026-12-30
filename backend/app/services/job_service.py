"""Job postings: draft → published → closed.

Only drafts can be deleted (applications exist only after publish). After publish only the
fields in EDITABLE_AFTER_PUBLISH change, because applicant scores were computed from the rest.
A passed deadline hides a job from the public list but never changes its status: status changes
are recruiter actions.
"""
from datetime import UTC, date, datetime

from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.core.errors import AppError
from app.core.time import kst_today
from app.models import Application, Company, JobCriterion, JobPosting, User
from app.models.job import EDITABLE_AFTER_PUBLISH, JobStatus
from app.schemas.job import JobCreate, JobUpdate


def _not_found() -> AppError:
    return AppError(404, "JOB_NOT_FOUND", "Job not found.")


def _check_deadline(deadline: date | None) -> None:
    if deadline is not None and deadline < kst_today():
        raise AppError(422, "DEADLINE_IN_PAST", "The deadline must be after today.")


def criteria_counts(db: Session, job_ids: list[int]) -> dict[int, int]:
    if not job_ids:
        return {}
    rows = db.execute(
        select(JobCriterion.job_id, func.count()).where(JobCriterion.job_id.in_(job_ids)).group_by(JobCriterion.job_id)
    )
    return dict(rows.all())


def applicant_counts(db: Session, job_ids: list[int]) -> dict[int, int]:
    if not job_ids:
        return {}
    rows = db.execute(
        select(Application.job_id, func.count()).where(Application.job_id.in_(job_ids)).group_by(Application.job_id)
    )
    return dict(rows.all())


# ── Access ──


def get_owned_job(db: Session, job_id: int, user: User) -> JobPosting:
    """The job if it belongs to the user's company. 404 otherwise, so other companies' job ids are not probeable."""
    job = db.get(JobPosting, job_id)
    if job is None or user.role != "company" or job.company_id != user.company_id:
        raise _not_found()
    return job


def get_published_job(db: Session, job_id: int) -> JobPosting:
    job = db.get(JobPosting, job_id)
    if job is None or job.status != JobStatus.PUBLISHED:
        raise _not_found()
    return job


def get_visible_job(db: Session, job_id: int, user: User | None) -> JobPosting:
    """Guests (user None) see published, unexpired jobs. Logged-in users also see expired published
    jobs; the owner also sees drafts and closed jobs."""
    job = db.get(JobPosting, job_id)
    if job is None:
        raise _not_found()
    if user is None:
        if job.status == JobStatus.PUBLISHED and (job.deadline is None or job.deadline >= kst_today()):
            return job
        raise _not_found()
    if job.status == JobStatus.PUBLISHED or (user.role == "company" and job.company_id == user.company_id):
        return job
    raise _not_found()


# ── Writes ──


def create(db: Session, user: User, data: JobCreate) -> JobPosting:
    _check_deadline(data.deadline)
    job = JobPosting(company_id=user.company_id, **data.model_dump(exclude={"language"}), language=data.language or user.locale)
    db.add(job)
    db.commit()
    db.refresh(job)
    return job


def update(db: Session, job: JobPosting, data: JobUpdate) -> JobPosting:
    changes = data.model_dump(exclude_unset=True)
    if job.status == JobStatus.CLOSED:
        raise AppError(409, "JOB_CLOSED", "A closed job cannot be edited.")
    if job.status == JobStatus.PUBLISHED and (locked := sorted(set(changes) - EDITABLE_AFTER_PUBLISH)):
        raise AppError(
            409,
            "JOB_FIELD_LOCKED",
            "A published job can only change its deadline, location and salary information.",
            fields=locked,
        )
    for field in ("title", "description", "employment_type", "location", "salary_note", "language"):
        if field in changes and changes[field] is None:
            raise AppError(422, "FIELD_REQUIRED", "This field cannot be empty.", fields=[field])
    if "deadline" in changes:
        _check_deadline(changes["deadline"])
    for field, value in changes.items():
        setattr(job, field, value)
    db.commit()
    db.refresh(job)
    return job


def publish(db: Session, job: JobPosting) -> JobPosting:
    from app.services.criteria_service import assert_publishable  # criteria_service imports this module

    if job.status != JobStatus.DRAFT:
        raise AppError(409, "JOB_NOT_DRAFT", "Only a draft job can be published.")
    if not job.description.strip():
        raise AppError(422, "JOB_INCOMPLETE", "Enter the job description to publish.", fields=["description"])
    _check_deadline(job.deadline)
    assert_publishable(job)
    job.status = JobStatus.PUBLISHED
    job.published_at = datetime.now(UTC)
    db.commit()
    db.refresh(job)
    return job


def close(db: Session, job: JobPosting) -> JobPosting:
    if job.status != JobStatus.PUBLISHED:
        raise AppError(409, "JOB_NOT_PUBLISHED", "Only a published job can be closed.")
    job.status = JobStatus.CLOSED
    job.closed_at = datetime.now(UTC)
    db.commit()
    db.refresh(job)
    return job


def delete(db: Session, job: JobPosting) -> None:
    if job.status != JobStatus.DRAFT:
        raise AppError(409, "JOB_NOT_DRAFT", "Only a draft job can be deleted.")
    db.delete(job)
    db.commit()


# ── Lists ──


def _public() -> list:
    return [JobPosting.status == JobStatus.PUBLISHED, or_(JobPosting.deadline.is_(None), JobPosting.deadline >= kst_today())]


def list_public(
    db: Session,
    q: str | None,
    limit: int,
    offset: int,
    location: str | None = None,
    employment_type: str | None = None,
    experience: str | None = None,
) -> tuple[list[JobPosting], int]:
    """Published jobs whose deadline has not passed, newest first. `q` looks in the title, the description (where
    the skills are named) and the company name. `experience`: `entry` (no minimum) or `experienced`."""
    where = _public()
    if q and q.strip():
        like = f"%{q.strip()}%"
        where.append(or_(JobPosting.title.ilike(like), JobPosting.description.ilike(like), JobPosting.company.has(Company.name.ilike(like))))
    if location:
        where.append(JobPosting.location == location)
    if employment_type:
        where.append(JobPosting.employment_type == employment_type)
    if experience == "entry":
        where.append(or_(JobPosting.min_experience_years.is_(None), JobPosting.min_experience_years == 0))
    elif experience == "experienced":
        where.append(JobPosting.min_experience_years > 0)
    total = db.scalar(select(func.count()).select_from(JobPosting).where(*where))
    jobs = db.scalars(
        select(JobPosting).where(*where).order_by(JobPosting.published_at.desc(), JobPosting.id.desc()).limit(limit).offset(offset)
    ).all()
    return list(jobs), total


def public_locations(db: Session) -> list[str]:
    """Every location of the public jobs, for the location filter (not narrowed by the other filters)."""
    rows = db.scalars(select(JobPosting.location).where(*_public(), JobPosting.location != "").distinct()).all()
    return sorted({r for r in rows if r})


def list_mine(db: Session, user: User) -> list[JobPosting]:
    return list(
        db.scalars(select(JobPosting).where(JobPosting.company_id == user.company_id).order_by(JobPosting.id.desc())).all()
    )
