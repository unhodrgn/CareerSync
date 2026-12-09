"""Deleting a CV or a whole account (docs/DECISIONS.md D122).

Nothing of a CV is kept as a file: the PDF is never stored (only its masked text), so deleting rows deletes the CV.
An account goes with everything that hangs off it through the database's ON DELETE CASCADE. The one RESTRICT on the way
(`applications.cv_profile_id`) is cleared first by deleting the seeker's applications.
"""
from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from app.core.errors import AppError
from app.models import Application, Company, CvProfile, User
from app.services import cv_service


def delete_cv(db: Session, user: User, profile_id: int) -> None:
    """Delete the CV that `profile_id` is a version of, every version included. Refused while an application uses it."""
    document = cv_service.get_own(db, user, profile_id).document
    versions = select(CvProfile.id).where(CvProfile.cv_document_id == document.id)
    if db.scalar(select(func.count()).select_from(Application).where(Application.cv_profile_id.in_(versions))):
        raise AppError(409, "CV_IN_USE", "This CV is part of an application, so it cannot be deleted on its own. Delete the account instead.")
    db.delete(document)  # its versions and chunks go with it (ORM cascade), and their scores and reports (ON DELETE CASCADE)
    db.commit()


def delete_account(db: Session, user: User, confirm_email: str) -> None:
    """Delete the account. A seeker's CVs, applications, evaluations, offers, interviews and preferences go with it. A company
    member's account goes alone while the company has other members; the last member's takes the company with it: its jobs,
    their applications and evaluations, its offers and projects."""
    if confirm_email.strip().lower() != user.email.lower():
        raise AppError(422, "DELETE_CONFIRM_MISMATCH", "Type the email of this account to confirm the deletion.")
    company_id = user.company_id if user.role == "company" else None
    if user.role == "seeker":
        db.execute(delete(Application).where(Application.seeker_id == user.id))
    db.execute(delete(User).where(User.id == user.id))
    if company_id is not None and not db.scalar(select(func.count()).select_from(User).where(User.company_id == company_id)):
        db.execute(delete(Company).where(Company.id == company_id))
    db.commit()
