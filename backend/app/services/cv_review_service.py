"""AI self-check of a seeker's own CV version (docs/DECISIONS.md D25).

Any own version, confirmed or not. Needs AI consent (`consent_ai_at`; the version is not checked, as for
upload, D17). The LLM sees only the masked CV text, so its part is cached per CV document × PROMPT_VERSION ×
method in `cv_reviews`; rule findings that depend on the edited profile are computed on every request.

AI_MODE=rules: the rules review, not stored. AI_MODE=llm: a cached LLM review if any; otherwise a short
transaction claims a lease in `career_llm_leases` within CAREER_DAILY_LLM_GENERATIONS per day (KST), releases
the row lock before calling the LLM, then stores the result and deletes the lease in a second short transaction.
Over the limit the rules review comes back with `limited: true`; an LLM failure returns the rules review and
stores nothing, so the next call retries.
"""
from datetime import UTC, datetime

from sqlalchemy import delete, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from ai.career.cv_review import CvReview, combine, make_llm_review, review_rules
from ai.parsing.extract import PROMPT_VERSION
from app.core.errors import AppError
from app.core.time import kst_ym
from app.models import CareerLlmLease, CvProfile, User
from app.models import CvReview as CvReviewRow
from app.schemas.cv import CvReviewItem, CvReviewOut
from app.services import ai_runtime, career_service, cv_service


def _out(profile_id: int, review: CvReview, method: str, limited: bool) -> CvReviewOut:
    def items(xs):
        return [CvReviewItem(title=i.title, detail=i.detail, cv_quote=i.cv_quote, affects_scoring=i.affects_scoring) for i in xs]

    return CvReviewOut(
        profile_id=profile_id,
        strengths=items(review.strengths),
        improvements=items(review.improvements),
        method=method,
        limited=limited,
    )


def _cached(db: Session, document_id: int, language: str) -> CvReviewRow | None:
    q = select(CvReviewRow).where(
        CvReviewRow.cv_document_id == document_id,
        CvReviewRow.language == language,
        CvReviewRow.prompt_version == PROMPT_VERSION,
        CvReviewRow.method.like("llm:%"),
    )
    return db.scalars(q.order_by(CvReviewRow.created_at.desc(), CvReviewRow.id.desc())).first()


def _store(db: Session, document_id: int, seeker_id: int, method: str, content: dict, language: str) -> None:
    try:
        with db.begin_nested():
            db.add(
                CvReviewRow(
                    cv_document_id=document_id,
                    seeker_id=seeker_id,
                    language=language,
                    prompt_version=PROMPT_VERSION,
                    method=method,
                    content=content,
                    created_at=datetime.now(UTC),
                )
            )
    except IntegrityError:
        pass  # stored by a concurrent request


def review(db: Session, user: User, profile_id: int) -> CvReviewOut:
    profile = cv_service.get_own(db, user, profile_id)
    if user.consent_ai_at is None:
        raise AppError(409, "AI_CONSENT_REQUIRED", "You can get a CV check after consenting to AI analysis.")
    seeker_id, language = user.id, user.locale  # one review per language (D119)
    pid = profile.id
    document_id = profile.cv_document_id
    text = profile.document.masked_text
    data = cv_service.to_profile_data(profile)
    skills = ai_runtime.skills()
    blocklists = career_service.interview_blocklists()

    def rules() -> CvReview:
        return review_rules(text, data, skills, kst_ym(), language)

    if ai_runtime.mode() != "llm":
        return _out(pid, rules(), "rules", False)
    if (hit := _cached(db, document_id, language)) is not None:
        return _out(pid, combine(CvReview.from_dict(hit.content), text, data, skills, language), hit.method, False)

    resource_key = f"cv_review:{seeker_id}:{document_id}:{PROMPT_VERSION}:{language}"

    def check_cached() -> CvReviewRow | None:
        return _cached(db, document_id, language)

    db.rollback()
    status, payload = career_service.claim_llm_lease(db, seeker_id, resource_key, check_cached)
    if status == "busy":
        wait_status, wait_hit = career_service.wait_for_lease_result(db, resource_key, check_cached)
        if wait_status == "cached" and wait_hit is not None:
            return _out(pid, combine(CvReview.from_dict(wait_hit.content), text, data, skills, language), wait_hit.method, False)
        if wait_status == "released":
            status, payload = career_service.claim_llm_lease(db, seeker_id, resource_key, check_cached)
        else:
            return _out(pid, rules(), "rules", False)

    if status == "cached" and payload is not None:
        return _out(pid, combine(CvReview.from_dict(payload.content), text, data, skills, language), payload.method, False)
    if status != "claimed":
        return _out(pid, rules(), "rules", status == "limited")

    token = payload
    released = False
    try:
        llm_part, method = make_llm_review(text, blocklists, ai_runtime.llm(), language)
        if llm_part is None:
            career_service.release_llm_lease(db, resource_key, token)
            released = True
            return _out(pid, rules(), "rules", False)
        _store(db, document_id, seeker_id, method, llm_part.to_dict(), language)
        db.execute(
            delete(CareerLlmLease).where(
                CareerLlmLease.resource_key == resource_key,
                CareerLlmLease.lease_token == token,
            )
        )
        db.commit()
        released = True
        return _out(pid, combine(llm_part, text, data, skills, language), method, False)
    finally:
        if not released:
            db.rollback()
            career_service.release_llm_lease(db, resource_key, token)
