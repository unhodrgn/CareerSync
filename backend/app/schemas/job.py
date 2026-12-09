from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, Field, field_validator

from ai.lang import Language

EmploymentType = Literal["full_time", "contract", "intern"]
JobStatusName = Literal["draft", "published", "closed"]


class JobCreate(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    description: str = Field("", max_length=10000, description="JD text; required before publishing")
    employment_type: EmploymentType = "full_time"
    min_experience_years: int | None = Field(None, ge=0, le=30, description="None = entry level")
    location: str = Field("", max_length=100)
    salary_note: str = Field("", max_length=100)
    deadline: date | None = None
    language: Language | None = Field(None, description="Language of the AI text for this job (D119); default: the recruiter's UI language")

    @field_validator("title")
    @classmethod
    def _title(cls, v: str) -> str:
        v = v.strip()
        if not v:
            raise ValueError("Enter a job title.")
        return v


class JobUpdate(BaseModel):
    """Partial update: only fields present in the request change. After publish only deadline, location, salary_note."""

    title: str | None = Field(None, min_length=1, max_length=200)
    description: str | None = Field(None, max_length=10000)
    employment_type: EmploymentType | None = None
    min_experience_years: int | None = Field(None, ge=0, le=30)
    location: str | None = Field(None, max_length=100)
    salary_note: str | None = Field(None, max_length=100)
    deadline: date | None = None
    language: Language | None = None

    @field_validator("title")
    @classmethod
    def _title(cls, v: str | None) -> str | None:
        if v is None:
            return None
        v = v.strip()
        if not v:
            raise ValueError("Enter a job title.")
        return v


class JobOut(BaseModel):
    id: int
    company_id: int
    company_name: str
    title: str
    description: str
    employment_type: EmploymentType
    min_experience_years: int | None
    location: str
    salary_note: str
    language: Language = Field(description="Language of the AI text for this job (D119)")
    deadline: date | None
    expired: bool = Field(description="Deadline has passed (shown as Closed); status is unchanged")
    status: JobStatusName
    criteria_count: int
    applicant_count: int = 0
    published_at: datetime | None
    closed_at: datetime | None
    created_at: datetime
    updated_at: datetime


class JobListItem(BaseModel):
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
    applicant_count: int = 0
    published_at: datetime | None


class JobPage(BaseModel):
    items: list[JobListItem]
    total: int
    limit: int
    offset: int
    # Every location of the public jobs, whatever the filters, for the location filter
    locations: list[str] = []
