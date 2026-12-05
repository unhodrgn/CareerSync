from datetime import datetime
from typing import Literal

from pydantic import BaseModel

from app.schemas.gate import RequiredGateOut

ApplicationStatusT = Literal["submitted", "reviewing", "interview", "on_hold", "passed", "rejected"]
EvaluationStatusT = Literal["pending", "done", "failed"]

AI_NOTICE = "AI analysis is for reference only. The company makes the final hiring decision."


class ApplicationOut(BaseModel):
    id: int
    job_id: int
    job_title: str
    company_name: str
    status: ApplicationStatusT
    evaluation_status: EvaluationStatusT | None
    created_at: datetime


class CriterionBrief(BaseModel):
    id: int
    name: str
    category: str
    # Effective weight used for Fit (criteria a newer blocklist blocks are left out and the rest rescaled)
    weight: float


class ScoreBrief(BaseModel):
    criterion_id: int
    score: int


class ApplicantRow(BaseModel):
    application_id: int
    rank: int | None  # None while the evaluation is pending or failed
    name: str
    email: str
    status: ApplicationStatusT
    applied_at: datetime
    experience_months: int
    evaluation_status: EvaluationStatusT
    fit: float | None
    strong_count: int
    scores: list[ScoreBrief]
    # Required criteria gate (D50): a label only; it never removes, re-ranks or changes an applicant
    required_gate: RequiredGateOut | None = None


class ExcludedBrief(BaseModel):
    id: int
    name: str


class ApplicantList(BaseModel):
    job_id: int
    job_title: str
    criteria: list[CriterionBrief]
    excluded_criteria: list[ExcludedBrief]
    # Applicants before the quick filters; `items` holds the filtered ones (ranks are over all applicants)
    total_count: int
    # After the quick filters, before paging; `pending_count`: evaluations still running among all applicants
    filtered_count: int = 0
    pending_count: int = 0
    limit: int | None = None
    offset: int = 0
    items: list[ApplicantRow]
    notice: str = AI_NOTICE


class SkillBasisItem(BaseModel):
    skill: str
    score: int
    entries: list[str]
    match: Literal["direct", "related", "missing"]
    related_skill: str | None


class DirectSkillBasis(BaseModel):
    skills: list[SkillBasisItem]
    base: int
    bonus: int
    cap: int


class CriterionEvaluation(BaseModel):
    criterion_id: int
    name: str
    description: str
    category: str
    weight: float
    score: int
    level: int
    reason: str
    evidence: list[str]
    method: str
    fit_contribution: float | None = None
    direct_skill_basis: DirectSkillBasis | None = None


class ApplicationCvSource(BaseModel):
    application_id: int
    job_id: int
    text: str


class EvaluationOut(BaseModel):
    application_id: int
    job_id: int
    name: str
    status: EvaluationStatusT
    error: str
    fit: float | None
    summary: str
    items: list[CriterionEvaluation]
    excluded_criteria: list[ExcludedBrief]
    llm_model: str
    embedding_model: str
    prompt_version: str
    finished_at: datetime | None
    # Required criteria gate (D50): the full result with the minimum, the experience used, basis, reason and evidence
    required_gate: RequiredGateOut | None = None
    notice: str = AI_NOTICE


class StatusUpdate(BaseModel):
    status: ApplicationStatusT
