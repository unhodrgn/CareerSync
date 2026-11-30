from datetime import date, datetime

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.schemas.application import AI_NOTICE, ApplicationStatusT, EvaluationStatusT
from app.schemas.job import EmploymentType, JobStatusName

PROJECT_MAX_TECHS = 20


class CompanyOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    intro: str
    talent_profile: str = Field(description="Who we look for (talent profile)")


class CompanyUpdate(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    intro: str = Field("", max_length=1000)
    talent_profile: str = Field("", max_length=1000, description="Who we look for (talent profile)")

    @field_validator("name")
    @classmethod
    def _name(cls, v: str) -> str:
        v = v.strip()
        if not v:
            raise ValueError("Enter a company name.")
        return v


class CompanyProjectIn(BaseModel):
    """A running project of the company (D23): shown on the profile and used as context for JD drafts, never in scoring."""

    name: str = Field(min_length=1, max_length=200)
    description: str = Field("", max_length=2000)
    techs: list[str] = Field(default_factory=list, max_length=PROJECT_MAX_TECHS)

    @field_validator("name")
    @classmethod
    def _name(cls, v: str) -> str:
        v = " ".join(v.split())
        if not v:
            raise ValueError("Enter a project name.")
        return v

    @field_validator("description")
    @classmethod
    def _description(cls, v: str) -> str:
        return v.strip()

    @field_validator("techs")
    @classmethod
    def _techs(cls, v: list[str]) -> list[str]:
        out = [" ".join(t.split()) for t in v]
        if any(not t or len(t) > 100 for t in out):
            raise ValueError("A technology name must be 1–100 characters.")
        return out


class CompanyProjectOut(BaseModel):
    id: int
    name: str
    description: str
    techs: list[str]
    created_at: datetime
    updated_at: datetime


class CompanyPublicOut(CompanyOut):
    """Public company profile: the profile plus its running projects (D23)."""

    projects: list[CompanyProjectOut]


class CompanyJobSummary(BaseModel):
    id: int
    company_id: int
    company_name: str
    title: str
    employment_type: EmploymentType
    min_experience_years: int | None
    location: str
    deadline: date | None
    status: JobStatusName
    expired: bool
    criteria_count: int
    published_at: datetime | None
    applicant_count: int


class CompanyStageCounts(BaseModel):
    submitted: int = 0
    reviewing: int = 0
    interview: int = 0
    on_hold: int = 0
    passed: int = 0
    rejected: int = 0


class WeeklyApplicationBucket(BaseModel):
    start_date: date
    count: int


class RecentApplicationSummary(BaseModel):
    application_id: int
    job_id: int
    job_title: str
    name: str
    status: ApplicationStatusT
    evaluation_status: EvaluationStatusT
    fit: float | None
    applied_at: datetime


class CompanyOverviewOut(BaseModel):
    """Single-request recruiter dashboard overview (jobs, KPI counts, stage breakdown, 6-week trend, recent activity)."""

    jobs: list[CompanyJobSummary]
    published_count: int
    draft_count: int
    closed_count: int
    active_pipeline_count: int
    total_applicants: int
    strong_fit_count: int
    pending_evaluations: int
    stage_counts: CompanyStageCounts
    weekly_counts: list[WeeklyApplicationBucket]
    recent_applications: list[RecentApplicationSummary]
    notice: str = AI_NOTICE
