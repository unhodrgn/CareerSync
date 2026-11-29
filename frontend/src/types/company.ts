// Mirrors backend/app/schemas/company.py.
import type { ApplicationStatus, EvaluationStatus } from './application';
import type { EmploymentType, JobListItem } from './job';

export interface CompanyOut {
  id: number;
  name: string;
  intro: string;
  /** Who we look for */
  talent_profile: string;
}

export interface CompanyProjectOut {
  id: number;
  name: string;
  description: string;
  techs: string[];
  created_at: string;
  updated_at: string;
}

/** Public company profile with its running projects (D23). */
export interface CompanyPublicOut extends CompanyOut {
  projects: CompanyProjectOut[];
}

export interface CompanyUpdate {
  name: string;
  intro: string;
  talent_profile: string;
}

export interface CompanyProjectIn {
  name: string;
  description: string;
  techs: string[];
}

/** Server limits (backend/app/schemas/company.py, company_project_service.MAX_PROJECTS). */
export const MAX_PROJECTS = 20;
export const PROJECT_MAX_TECHS = 20;

export interface CompanyJobSummary {
  id: number;
  company_id: number;
  company_name: string;
  title: string;
  employment_type: EmploymentType;
  min_experience_years: number | null;
  location: string;
  deadline: string | null;
  status: JobListItem['status'];
  expired: boolean;
  criteria_count: number;
  published_at: string | null;
  applicant_count: number;
}

export interface CompanyStageCounts {
  submitted: number;
  reviewing: number;
  interview: number;
  on_hold: number;
  passed: number;
  rejected: number;
}

export interface WeeklyApplicationBucket {
  start_date: string;
  count: number;
}

export interface RecentApplicationSummary {
  application_id: number;
  job_id: number;
  job_title: string;
  name: string;
  status: ApplicationStatus;
  evaluation_status: EvaluationStatus;
  fit: number | null;
  applied_at: string;
}

export interface CompanyOverviewOut {
  jobs: CompanyJobSummary[];
  published_count: number;
  draft_count: number;
  closed_count: number;
  active_pipeline_count: number;
  total_applicants: number;
  strong_fit_count: number;
  pending_evaluations: number;
  stage_counts: CompanyStageCounts;
  weekly_counts: WeeklyApplicationBucket[];
  recent_applications: RecentApplicationSummary[];
  notice: string;
}
