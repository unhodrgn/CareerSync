"""Seeker CV upload, analysis, review and confirmation.

Flow: PDF → text → PII masking → structuring (LLM or rules) → seeker edits and confirms.
Only a confirmed profile can be used to apply. Every edit is a new profile version.
"""
import hashlib
from datetime import UTC, datetime

from sqlalchemy import func, select
from sqlalchemy.orm import Session, selectinload

from ai.guardrails.cv_clean import clean_cv
from ai.parsing.extract import normalize_profile, structure_cv, total_experience_months
from ai.parsing.pdf import PdfError, extract_text
from ai.parsing.pii import mask_pii
from ai.parsing.profile import CV_SCHEMA_VERSION, CvProfile as ProfileData
from ai.scoring.retrieval import cv_chunks
from app.core.errors import AppError
from app.models import (
    CvCertificate,
    CvDocument,
    CvDocumentChunk,
    CvEducation,
    CvExperience,
    CvProfile,
    CvProject,
    CvProjectTech,
    CvSkill,
    User,
)
from app.schemas.cv import CvOut
from app.core.config import settings
from app.core.time import kst_ym
from app.services import ai_runtime, quota_service


def _seeker_only(user: User) -> None:
    if user.role != "seeker":
        raise AppError(403, "SEEKER_ONLY", "Available to job seeker accounts only.")


def _not_found() -> AppError:
    return AppError(404, "CV_NOT_FOUND", "CV not found.")


def _fill_relational_profile(row: CvProfile, data: ProfileData) -> None:
    row.summary = data.summary

    row.skills = [
        CvSkill(skill_name=skill)
        for skill in data.skills
    ]

    row.experiences = [
        CvExperience(
            org=item.org,
            role=item.role,
            start=item.start,
            end=item.end,
            description=item.description,
            source=item.source,
        )
        for item in data.experiences
    ]

    row.projects = [
        CvProject(
            name=item.name,
            role=item.role,
            description=item.description,
            source=item.source,
            techs=[
                CvProjectTech(tech_name=tech)
                for tech in item.tech
            ],
        )
        for item in data.projects
    ]

    row.educations = [
        CvEducation(
            school=item.school,
            major=item.major,
            degree=item.degree,
            source=item.source,
        )
        for item in data.education
    ]

    row.certificates = [
        CvCertificate(
            name=item.name,
            date=item.date,
            source=item.source,
        )
        for item in data.certificates
    ]


# Everything to_profile_data and the masked text read, loaded with the profiles in a few queries (not per row)
PROFILE_LOAD = (
    selectinload(CvProfile.document),
    selectinload(CvProfile.skills),
    selectinload(CvProfile.experiences),
    selectinload(CvProfile.projects).selectinload(CvProject.techs),
    selectinload(CvProfile.educations),
    selectinload(CvProfile.certificates),
)


def to_profile_data(row: CvProfile) -> ProfileData:
    return ProfileData(
        skills=[item.skill_name for item in row.skills],
        experiences=[
            {
                "org": item.org,
                "role": item.role,
                "start": item.start,
                "end": item.end,
                "description": item.description,
                "source": item.source,
            }
            for item in row.experiences
        ],
        projects=[
            {
                "name": item.name,
                "role": item.role,
                "tech": [tech.tech_name for tech in item.techs],
                "description": item.description,
                "source": item.source,
            }
            for item in row.projects
        ],
        education=[
            {
                "school": item.school,
                "major": item.major,
                "degree": item.degree,
                "source": item.source,
            }
            for item in row.educations
        ],
        certificates=[
            {
                "name": item.name,
                "date": item.date,
                "source": item.source,
            }
            for item in row.certificates
        ],
        summary=row.summary,
    )


def to_out(p: CvProfile) -> CvOut:
    data = to_profile_data(p)
    return CvOut(
        id=p.id,
        document_id=p.cv_document_id,
        file_name=p.document.file_name,
        pages=p.document.pages,
        version=p.version,
        profile=data,
        method=p.method,
        confirmed=p.confirmed_at is not None,
        confirmed_at=p.confirmed_at,
        masked_kinds=list(p.document.masked_kinds or []),
        masked_text=p.document.masked_text or "",
        total_experience_months=total_experience_months(data.experiences, kst_ym()),
        created_at=p.created_at,
    )


def build_document_chunks(masked_text: str) -> list[CvDocumentChunk]:
    """Chunk masked CV text (raw and cleaned views) and embed each unique chunk once for reuse across evaluations."""
    raw_chunks = cv_chunks(masked_text)
    cleaned = clean_cv(masked_text)
    clean_items = cv_chunks(cleaned.text) if cleaned else []
    unique: list[tuple[str, str]] = []
    seen: set[str] = set()
    for chunk in (*raw_chunks, *clean_items):
        if chunk.text and chunk.text not in seen:
            seen.add(chunk.text)
            unique.append((chunk.section, chunk.text))
    if not unique:
        return []
    embedder = ai_runtime.embedder()
    vectors = embedder.embed([text for _, text in unique], kind="passage")
    return [
        CvDocumentChunk(
            chunk_index=idx,
            section=section[:30],
            text=text,
            embedding_model=embedder.name,
            embedding=list(vec),
        )
        for idx, ((section, text), vec) in enumerate(zip(unique, vectors, strict=True))
    ]


def load_precomputed_vectors(db: Session, cv_document_id: int, embedding_model: str) -> dict[str, list[float]]:
    """Return cached chunk vectors for `cv_document_id` produced by `embedding_model`."""
    rows = db.scalars(
        select(CvDocumentChunk).where(
            CvDocumentChunk.cv_document_id == cv_document_id,
            CvDocumentChunk.embedding_model == embedding_model,
        )
    )
    return {row.text: [float(x) for x in row.embedding] for row in rows if row.embedding is not None}


def upload(db: Session, user: User, file_name: str, data: bytes) -> CvProfile:
    _seeker_only(user)
    # Any AI consent is enough (not the newest version): CV analysis was a purpose from the start (D17)
    if user.consent_ai_at is None:
        raise AppError(409, "AI_CONSENT_REQUIRED", "Your CV can be analyzed after you consent to AI analysis.")
    try:
        pdf = extract_text(data)
    except PdfError as e:
        raise AppError(422, e.code, e.message) from e
    if not quota_service.take_slot(db, scope_type="seeker", scope_id=user.id, kind="cv_upload", limit=settings.CV_DAILY_UPLOADS):
        raise AppError(429, "CV_DAILY_LIMIT", f"You can upload up to {settings.CV_DAILY_UPLOADS} CVs a day.")
    # PostgreSQL text cannot hold U+0000, and a PDF or a file name can carry one: dropped before anything is made from it, never refused (D74)
    masked = mask_pii(pdf.text.replace("\x00", ""), [user.display_name] if user.display_name else [], ai_runtime.skills())
    profile, method = structure_cv(masked.text, ai_runtime.skills(), ai_runtime.llm(), user.locale)  # summary in the seeker's language (D119)
    chunks = build_document_chunks(masked.text)
    doc = CvDocument(
        seeker_id=user.id,
        file_name=file_name.replace("\x00", "")[:255] or "cv.pdf",
        sha256=hashlib.sha256(data).hexdigest(),
        pages=pdf.pages,
        masked_text=masked.text,
        masked_kinds=list(masked.masked),
        chunks=chunks,
    )
    new_profile = CvProfile(
        seeker_id=user.id,
        version=1,
        schema_version=CV_SCHEMA_VERSION,
        method=method,
    )

    _fill_relational_profile(new_profile, profile)

    doc.profiles.append(new_profile)
    db.add(doc)
    db.commit()
    db.refresh(doc)
    return doc.profiles[-1]


def latest(db: Session, user: User) -> CvProfile:
    """The newest profile version of the seeker's newest CV."""
    _seeker_only(user)
    p = db.scalars(
        select(CvProfile)
        .where(CvProfile.seeker_id == user.id)
        .order_by(CvProfile.cv_document_id.desc(), CvProfile.version.desc())
        .limit(1)
    ).first()
    if p is None:
        raise _not_found()
    return p


def latest_confirmed(db: Session, user: User) -> CvProfile | None:
    p = latest(db, user)
    return p if p.confirmed_at is not None else None


def get_own(db: Session, user: User, profile_id: int) -> CvProfile:
    _seeker_only(user)
    p = db.get(CvProfile, profile_id)
    if p is None or p.seeker_id != user.id:
        raise _not_found()
    return p


def update(db: Session, user: User, profile_id: int, data: ProfileData, confirm: bool) -> CvProfile:
    """Save the seeker's edits as a new version of the same document."""
    current = get_own(db, user, profile_id)
    # Lock the parent document row so concurrent edits never generate duplicate version numbers.
    db.scalars(select(CvDocument).where(CvDocument.id == current.cv_document_id).with_for_update()).one()
    newest = db.scalar(select(func.max(CvProfile.version)).where(CvProfile.cv_document_id == current.cv_document_id)) or 0
    cleaned = normalize_profile(data, ai_runtime.skills())
    p = CvProfile(
        cv_document_id=current.cv_document_id,
        seeker_id=user.id,
        version=newest + 1,
        schema_version=CV_SCHEMA_VERSION,
        method="seeker",
        confirmed_at=datetime.now(UTC) if confirm else None,
    )

    _fill_relational_profile(p, cleaned)

    db.add(p)
    db.commit()
    db.refresh(p)
    return p
