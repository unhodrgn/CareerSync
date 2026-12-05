"""Saved jobs of a signed-in seeker (D108): ids only, newest first. Saving and removing are idempotent."""
from sqlalchemy import delete, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.errors import AppError
from app.models import SavedJob, User
from app.services import job_service


def _seeker_only(user: User) -> None:
    if user.role != "seeker":
        raise AppError(403, "SEEKER_ONLY", "Available to job seeker accounts only.")


def job_ids(db: Session, user: User) -> list[int]:
    _seeker_only(user)
    return list(db.scalars(select(SavedJob.job_id).where(SavedJob.seeker_id == user.id).order_by(SavedJob.created_at.desc(), SavedJob.id.desc())))


def save(db: Session, user: User, job_id: int) -> None:
    _seeker_only(user)
    job_service.get_visible_job(db, job_id, user)  # 404 for a job the seeker cannot see
    if db.scalar(select(SavedJob.id).where(SavedJob.seeker_id == user.id, SavedJob.job_id == job_id)) is not None:
        return
    db.add(SavedJob(seeker_id=user.id, job_id=job_id))
    try:
        db.commit()
    except IntegrityError:  # the same save from another tab at the same moment
        db.rollback()


def remove(db: Session, user: User, job_id: int) -> None:
    _seeker_only(user)
    db.execute(delete(SavedJob).where(SavedJob.seeker_id == user.id, SavedJob.job_id == job_id))
    db.commit()
