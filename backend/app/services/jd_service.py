"""JD help for companies: criteria suggestions from a JD (`/analyze`) and AI JD drafts (docs/DECISIONS.md D24).

- `/analyze` (issue 7): suggestions that saving would reject — a criteria guardrail hit, or an education
  criterion without a major (D13) — are left out and listed in `blocked`; the rest are rescaled to 100.
  Nothing is logged to `criteria_guardrail_logs`: these are AI suggestions, not company input.
  Successful LLM analysis of a saved job stores a requirement snapshot, not actual criteria. Preview is never stored.
- `/jd-draft`: only for the company's own draft job; nothing is saved. In AI_MODE=llm a company gets at most
  JD_DAILY_LLM_DRAFTS LLM drafts per day (KST); over that the template comes back with `limited: true`.
  The count lives in process memory, so it resets on restart and assumes one backend process (D24).
"""
import hashlib
import json
import logging

from sqlalchemy import select
from sqlalchemy.orm import Session

from ai.jd.draft import DraftInput, ProjectInfo, make_draft
from ai.parsing.extract import analyze_jd, fix_weights
from ai.llm import telemetry
from ai.llm.client import LLMClient, LLMError
from ai.parsing.profile import JdAnalysis, SuggestedCriterion
from ai.lang import say
from ai.parsing.universal_jd import SCHEMA_VERSION, TEXTS as JD_TEXTS, analyze_universal_jd
from ai.scoring.scorers import education_target
from app.core.config import settings
from app.core.errors import AppError
from app.models import Company, CompanyProject, User
from app.models.job import JobRequirementAnalysis, JobStatus
from app.schemas.cv import BlockedSuggestion, DroppedSentence, CriteriaPreviewIn, CriteriaPreviewOut, JdAnalysisOut, JdDraftIn, JdDraftOut, JdDraftSections
from app.core.time import KST  # noqa: F401  (re-exported for callers that import it from here)
from app.services import ai_runtime, criteria_service, job_service, quota_service

log = logging.getLogger(__name__)
MAJOR_REQUIRED_REASON = "An education (major) criterion must name at least one major."

# ── /analyze ──


def screen_suggestions(items: list[SuggestedCriterion]) -> tuple[list[SuggestedCriterion], list[BlockedSuggestion]]:
    kept, blocked = [], []
    for item in items:
        result = criteria_service.check(item.name, item.description)
        if not result.allowed:
            hit = result.hits[0]
            blocked.append(BlockedSuggestion(name=item.name, code="CRITERIA_BLOCKED", reason=f"{hit.reason} ({hit.law_ref})"))
        elif item.category == "education" and education_target(item.name, item.description) == ([], False):
            blocked.append(BlockedSuggestion(name=item.name, code="CRITERIA_MAJOR_REQUIRED", reason=MAJOR_REQUIRED_REASON))
        else:
            kept.append(item)
    return (fix_weights(kept) if blocked else kept), blocked


def _analyze_source(title: str, text: str, min_years: int | None, llm: LLMClient | None, language: str,
                    legacy_label: str = "") -> tuple[JdAnalysis, str]:
    if llm is None:
        return analyze_jd(title, legacy_label + text, min_years, ai_runtime.skills(), None, language)
    try:
        return analyze_universal_jd(title, text, min_years, llm, language), f"llm:{llm.model}"
    except LLMError as exc:
        # Preserve the existing rules fallback and make its provenance explicit.
        log.warning("Universal JD analysis failed, using rules: %s", type(exc).__name__)
        telemetry.fallback("jd_universal", "llm_error")
        analysis, method = analyze_jd(title, legacy_label + text, min_years, ai_runtime.skills(), None, language)
        analysis.warnings.append(say(JD_TEXTS["llm_failed"], language))
        return analysis, method


def _screen(analysis: JdAnalysis, language: str) -> list[BlockedSuggestion]:
    analysis.criteria, blocked = screen_suggestions(analysis.criteria)
    if analysis.requirement_schema:
        prefix = say(JD_TEXTS["unmapped"], language, ids="")
        analysis.warnings = [w for w in analysis.warnings if not w.startswith(prefix)]
        covered = {rid for c in analysis.criteria for rid in c.requirement_ids}
        missing = {r.requirement_id for r in analysis.requirements} - covered
        if missing:
            analysis.warnings.append(prefix + ", ".join(sorted(missing)))
    return blocked


def _source_digest(job) -> str:
    return hashlib.sha256(json.dumps([job.title, job.description, job.min_experience_years],
                                     ensure_ascii=False).encode("utf-8")).hexdigest()


def analyze(db: Session, user: User, job_id: int) -> JdAnalysisOut:
    job = job_service.get_owned_job(db, job_id, user)
    llm, limited = ai_runtime.llm(), False
    digest = _source_digest(job)
    if llm is not None:
        cached = db.scalars(
            select(JobRequirementAnalysis).where(
                JobRequirementAnalysis.job_id == job.id,
                JobRequirementAnalysis.source_sha256 == digest,
                JobRequirementAnalysis.schema_version == SCHEMA_VERSION,
                JobRequirementAnalysis.method == f"llm:{llm.model}",
                JobRequirementAnalysis.language == job.language,
            )
        ).first()
        if cached is not None:
            cached_analysis = JdAnalysis.model_validate(cached.payload)
            cached_blocked = _screen(cached_analysis, job.language)
            return JdAnalysisOut(job_id=job.id, analysis=cached_analysis, blocked=cached_blocked, method=cached.method)
        if not take_analyze_llm_slot(db, job.company_id):
            llm, limited = None, True
    analysis, method = _analyze_source(job.title, job.description, job.min_experience_years, llm, job.language)
    unscreened = analysis.model_dump(mode="json")  # stored before _screen, so a cache hit lists `blocked` again
    blocked = _screen(analysis, job.language)
    if analysis.requirement_schema:
        existing = db.scalar(
            select(JobRequirementAnalysis.id).where(
                JobRequirementAnalysis.job_id == job.id,
                JobRequirementAnalysis.source_sha256 == digest,
                JobRequirementAnalysis.schema_version == analysis.requirement_schema,
                JobRequirementAnalysis.method == method,
                JobRequirementAnalysis.language == job.language,
            )
        )
        if existing is None:
            db.add(JobRequirementAnalysis(job_id=job.id, source_sha256=digest,
                                         schema_version=analysis.requirement_schema, method=method,
                                         language=job.language, payload=unscreened))
            db.commit()
    return JdAnalysisOut(job_id=job.id, analysis=analysis, blocked=blocked, method=method, limited=limited)


def preview(db: Session, body: CriteriaPreviewIn, company_id: int | None = None, language: str = "en") -> CriteriaPreviewOut:
    """Analyze unsaved source material; internal specifications are never published or stored. There is no job yet, so the
    suggestions are in the recruiter's language (D119)."""
    llm, limited = ai_runtime.llm(), False
    if llm is not None and company_id is not None and not take_preview_llm_slot(db, company_id):
        llm, limited = None, True
    label = "Internal project specification" if body.source_type == "project_spec" else "Job posting text"
    analysis, method = _analyze_source(body.title, body.text, body.min_experience_years, llm, language, f"{label}\n")
    blocked = _screen(analysis, language)
    return CriteriaPreviewOut(analysis=analysis, blocked=blocked, method=method, limited=limited)


# ── /jd-draft & /criteria-preview limits ──

_KINDS = ("jd_draft", "criteria_preview", "jd_analyze")


def _take(db: Session, company_id: int, kind: str, limit: int) -> bool:
    return quota_service.take_slot(db, scope_type="company", scope_id=company_id, kind=kind, limit=limit)


def take_llm_slot(db: Session, company_id: int) -> bool:
    """Count one LLM draft for today (KST) in `daily_quotas`; False when the daily limit is reached."""
    return _take(db, company_id, "jd_draft", settings.JD_DAILY_LLM_DRAFTS)


def take_preview_llm_slot(db: Session, company_id: int) -> bool:
    """Count one LLM criteria preview for today (KST); False when the daily limit is reached."""
    return _take(db, company_id, "criteria_preview", settings.COMPANY_DAILY_LLM_PREVIEWS)


def take_analyze_llm_slot(db: Session, company_id: int) -> bool:
    """Count one uncached LLM JD analysis for today (KST); False when the daily limit is reached."""
    return _take(db, company_id, "jd_analyze", settings.COMPANY_DAILY_LLM_ANALYSES)


def reset_counts(db: Session | None = None) -> None:
    quota_service.reset_counts(db, kinds=_KINDS)


def _projects(db: Session, company_id: int, ids: list[int]) -> list[CompanyProject]:
    ids = list(dict.fromkeys(ids))
    if not ids:
        return []
    found = {
        p.id: p
        for p in db.scalars(select(CompanyProject).where(CompanyProject.id.in_(ids), CompanyProject.company_id == company_id))
    }
    if len(found) != len(ids):
        raise AppError(404, "PROJECT_NOT_FOUND", "Project not found.")
    return [found[i] for i in ids]


def draft(db: Session, user: User, job_id: int, body: JdDraftIn) -> JdDraftOut:
    job = job_service.get_owned_job(db, job_id, user)
    if job.status != JobStatus.DRAFT:
        raise AppError(409, "JOB_NOT_DRAFT", "An AI draft can only be created for a draft job.")
    projects = _projects(db, job.company_id, body.project_ids)
    company = db.get(Company, job.company_id)
    inp = DraftInput(
        title=job.title,
        employment_type=job.employment_type,
        min_experience_years=job.min_experience_years,
        keywords=tuple(body.keywords),
        notes=body.notes.strip(),
        company_name=company.name,
        company_intro=company.intro,
        talent_profile=company.talent_profile,
        projects=tuple(ProjectInfo(p.name, p.description, tuple(t.tech_name for t in p.techs)) for p in projects),
    )
    llm, limited = ai_runtime.llm(), False
    if llm is not None and not take_llm_slot(db, job.company_id):
        llm, limited = None, True
    result, method = make_draft(inp, ai_runtime.skills(), criteria_service.blocklist(), llm, job.language)
    return JdDraftOut(
        job_id=job.id,
        description=result.description,
        sections=JdDraftSections(
            intro=result.intro,
            responsibilities=result.responsibilities,
            requirements=result.requirements,
            preferred=result.preferred,
        ),
        dropped=[DroppedSentence(text=d.text, reason=d.reason) for d in result.dropped],
        method=method,
        limited=limited,
    )
