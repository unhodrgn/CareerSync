"""Talent offers: a company invites an anonymous seeker; the seeker accepts or rejects (docs/DECISIONS.md D3, D20).

- One live offer per (company, seeker): a pending (not expired) or accepted one blocks a new offer for any job.
  After a rejection the company cannot offer the same job again; another job is fine (issue 23).
- A company sends at most OFFER_DAILY_LIMIT offers per day (KST). Creation locks the `companies` row, so
  two recruiters of one company cannot create duplicates or overrun the limit at the same time.
- A pending offer expires OFFER_EXPIRY_DAYS after `created_at` (computed, shown as `expired`).
- Accept, reject and cancel are one conditional UPDATE each (`WHERE status = 'pending'` and not expired),
  so of two concurrent answers exactly one wins.
- Contact details (`display_name`, email) reach the company only after `accepted`. The anonymous profile
  is shown only while the seeker is public with current AI consent (Q10); answering stays possible.
"""
from datetime import UTC, datetime, timedelta

from sqlalchemy import func, select, update
from sqlalchemy.orm import Session, selectinload

from app.core.config import settings
from app.core.errors import AppError
from app.core.time import kst_day_start_utc
from app.models import Company, TalentOffer, User
from app.models.matching import TalentOfferStatus
from app.schemas.offer import Contact, OfferCreate, OfferJob, SeekerOffer, SentOffer
from app.services import talent_service



def _not_found() -> AppError:
    return AppError(404, "OFFER_NOT_FOUND", "Offer not found.")


def _utc(dt: datetime | None) -> datetime | None:
    """Timestamps out of the API always carry UTC (SQLite returns them naive)."""
    return dt.replace(tzinfo=UTC) if dt is not None and dt.tzinfo is None else dt


def _expires_at(offer: TalentOffer) -> datetime:
    return _utc(offer.created_at) + timedelta(days=settings.OFFER_EXPIRY_DAYS)


def sent_today(db: Session, company_id: int) -> int:
    start = kst_day_start_utc()
    return db.scalar(
        select(func.count()).select_from(TalentOffer).where(TalentOffer.company_id == company_id, TalentOffer.created_at >= start)
    )


# ── Company ──


def create(db: Session, user: User, data: OfferCreate) -> TalentOffer:
    job = talent_service.published_own_job(db, user, data.job_id)
    db.execute(select(Company.id).where(Company.id == job.company_id).with_for_update())

    # The anonymous ID is a keyed hash: match it over IDs only, then load just that seeker
    seeker_id = next(
        (i for i in talent_service.pool_seeker_ids(db, job) if talent_service.anonymous_id(job.company_id, i) == data.anonymous_id),
        None,
    )
    found = talent_service.public_pool(db, job, seeker_id) if seeker_id is not None else []
    if not found:
        raise AppError(404, "TALENT_NOT_FOUND", "No candidate you can send an offer to was found.")
    seeker, pref, profile = found[0]
    offers = list(db.scalars(select(TalentOffer).where(TalentOffer.company_id == job.company_id, TalentOffer.seeker_id == seeker.id)))
    blocking = talent_service.blocking_offer(offers, job.id)
    if blocking is not None and blocking.status == TalentOfferStatus.REJECTED:
        raise AppError(409, "OFFER_REJECTED", "This candidate already declined an offer for this job.")
    if blocking is not None:
        raise AppError(409, "OFFER_EXISTS", "This candidate already has an open or accepted offer from you.", offer_id=blocking.id)
    # Same rule as the talent list: the seeker must currently pass Pref, the required criteria gate (D50) and Fit
    if not talent_service.qualifies(db, job, pref, profile):
        raise AppError(404, "TALENT_NOT_FOUND", "No candidate you can send an offer to was found.")
    if sent_today(db, job.company_id) >= settings.OFFER_DAILY_LIMIT:
        raise AppError(429, "OFFER_DAILY_LIMIT", f"You can send up to {settings.OFFER_DAILY_LIMIT} offers a day.")

    offer = TalentOffer(
        company_id=job.company_id,
        seeker_id=seeker.id,
        job_id=job.id,
        status=TalentOfferStatus.PENDING,
        message=data.message,
        created_at=datetime.now(UTC),
    )
    db.add(offer)
    db.commit()
    db.refresh(offer)
    return offer


def sent(db: Session, user: User, job_id: int | None) -> list[TalentOffer]:
    q = select(TalentOffer).where(TalentOffer.company_id == user.company_id)
    if job_id is not None:
        q = q.where(TalentOffer.job_id == job_id)
    q = q.options(selectinload(TalentOffer.job), selectinload(TalentOffer.seeker))
    return list(db.scalars(q.order_by(TalentOffer.created_at.desc(), TalentOffer.id.desc())))


def _answer(db: Session, offer_id: int, owner, status: str) -> TalentOffer:
    """One conditional UPDATE: only a pending, unexpired offer of this owner changes."""
    now = datetime.now(UTC)
    result = db.execute(
        update(TalentOffer)
        .where(
            TalentOffer.id == offer_id,
            owner,
            TalentOffer.status == TalentOfferStatus.PENDING,
            TalentOffer.created_at > now - timedelta(days=settings.OFFER_EXPIRY_DAYS),
        )
        .values(status=status, responded_at=now)
        .execution_options(synchronize_session=False)
    )
    if result.rowcount != 1:
        db.rollback()
        offer = db.scalars(select(TalentOffer).where(TalentOffer.id == offer_id, owner)).first()
        if offer is None:
            raise _not_found()
        if talent_service.offer_expired(offer):
            raise AppError(409, "OFFER_EXPIRED", "This offer has expired.")
        raise AppError(409, "OFFER_NOT_PENDING", "This offer has already been handled.", status=offer.status)
    db.commit()
    offer = db.get(TalentOffer, offer_id)
    db.refresh(offer)
    return offer


def cancel(db: Session, user: User, offer_id: int) -> TalentOffer:
    return _answer(db, offer_id, TalentOffer.company_id == user.company_id, TalentOfferStatus.CANCELLED)


# ── Seeker ──


def _seeker_only(user: User) -> None:
    if user.role != "seeker":
        raise AppError(403, "SEEKER_ONLY", "Available to job seeker accounts only.")


def mine(db: Session, user: User) -> list[TalentOffer]:
    _seeker_only(user)
    return list(
        db.scalars(
            select(TalentOffer)
            .where(TalentOffer.seeker_id == user.id)
            .options(selectinload(TalentOffer.job), selectinload(TalentOffer.company))
            .order_by(TalentOffer.created_at.desc(), TalentOffer.id.desc())
        )
    )


def respond(db: Session, user: User, offer_id: int, accept: bool) -> TalentOffer:
    """Allowed even after the seeker turned the opt-in off or withdrew AI consent (Q10)."""
    _seeker_only(user)
    status = TalentOfferStatus.ACCEPTED if accept else TalentOfferStatus.REJECTED
    return _answer(db, offer_id, TalentOffer.seeker_id == user.id, status)


# ── Output ──


def to_seeker_out(db: Session, offer: TalentOffer) -> SeekerOffer:
    job = offer.job
    return SeekerOffer(
        offer_id=offer.id,
        company_name=offer.company.name,
        job=OfferJob(job_id=job.id, title=job.title, location=job.location, employment_type=job.employment_type) if job else None,
        message=offer.message,
        status=talent_service.offer_status(offer),
        created_at=_utc(offer.created_at),
        expires_at=_expires_at(offer),
        responded_at=_utc(offer.responded_at),
    )


def to_sent_out(db: Session, offer: TalentOffer) -> SentOffer:
    return to_sent_outs(db, [offer])[0]


def to_sent_outs(db: Session, offers: list[TalentOffer]) -> list[SentOffer]:
    visible = talent_service.visible_profiles(db, [o.seeker_id for o in offers])
    return [_sent_out(o, visible.get(o.seeker_id)) for o in offers]


def _sent_out(offer: TalentOffer, visible) -> SentOffer:
    job = offer.job
    accepted = offer.status == TalentOfferStatus.ACCEPTED
    return SentOffer(
        offer_id=offer.id,
        job_id=offer.job_id,
        job_title=job.title if job else None,
        anonymous_id=talent_service.anonymous_id(offer.company_id, offer.seeker_id),
        message=offer.message,
        status=talent_service.offer_status(offer),
        created_at=_utc(offer.created_at),
        expires_at=_expires_at(offer),
        responded_at=_utc(offer.responded_at),
        candidate=talent_service.anonymous_profile(*visible) if visible else None,
        contact=Contact(display_name=offer.seeker.display_name, email=offer.seeker.email) if accepted else None,
    )
