// Mirrors backend/app/schemas/job.py.
import type { Locale } from '@/components/common/locale';

export type EmploymentType = 'full_time' | 'contract' | 'intern';
export type JobStatusName = 'draft' | 'published' | 'closed';

export interface JobOut {
  id: number;
  company_id: number;
  company_name: string;
  title: string;
  description: string;
  employment_type: EmploymentType;
  /** null = Entry level. */
  min_experience_years: number | null;
  location: string;
  salary_note: string;
  /** Language of the AI text for this job (D119). */
  language: Locale;
  /** `YYYY-MM-DD` or null (Open until filled). */
  deadline: string | null;
  /** The deadline has passed (shown as Close); status is unchanged. */
  expired: boolean;
  status: JobStatusName;
  criteria_count: number;
  applicant_count?: number;
  published_at: string | null;
  closed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface JobListItem {
  id: number;
  company_id: number;
  company_name: string;
  title: string;
  employment_type: EmploymentType;
  min_experience_years: number | null;
  location: string;
  deadline: string | null;
  status: JobStatusName;
  expired: boolean;
  criteria_count: number;
  applicant_count?: number;
  published_at: string | null;
}

export interface JobPage {
  items: JobListItem[];
  total: number;
  limit: number;
  offset: number;
  /** Every location of the public jobs, whatever the filters (for the location filter). */
  locations: string[];
}

export const EMPLOYMENT_TYPES: EmploymentType[] = ['full_time', 'contract', 'intern'];

export interface JobCreate {
  title: string;
  description: string;
  employment_type: EmploymentType;
  min_experience_years: number | null;
  location: string;
  salary_note: string;
  deadline: string | null;
  /** Default: the recruiter's UI language (D119). */
  language?: Locale;
}

/** Partial update: only the fields sent change. After publish only deadline, location and salary_note. */
export type JobUpdate = Partial<JobCreate>;

export interface SuggestedCriterion {
  name: string;
  description: string;
  category: string;
  weight: number;
  requirement_ids?: string[];
}

export interface BlockedSuggestion {
  name: string;
  /** CRITERIA_BLOCKED (legal guardrail) or CRITERIA_MAJOR_REQUIRED (education without a major, D13). */
  code: string;
  reason: string;
}

export interface JdRequirement {
  requirement_id: string;
  role: string;
  kind: 'required' | 'preferred' | 'responsibility' | 'unspecified';
  category: string;
  text: string;
  source: string;
  condition: string;
  logic: 'single' | 'all' | 'any' | 'complex' | 'unspecified';
  alternatives: string[];
}

export interface JdAnalysisOut {
  job_id: number;
  analysis: {
    profile: Record<string, unknown>;
    criteria: SuggestedCriterion[];
    requirements?: JdRequirement[];
    requirement_schema?: string | null;
    warnings?: string[];
  };
  blocked: BlockedSuggestion[];
  method: string;
  notice: string;
}

export type SourceType = 'job_posting' | 'project_spec';

export interface CriteriaPreviewIn {
  source_type: SourceType;
  title: string;
  text: string;
  min_experience_years: number | null;
}

export interface CriteriaPreviewOut extends Omit<JdAnalysisOut, 'job_id'> {
  limited?: boolean;
}
export interface PosterTextOut {
  text: string;
}

export interface JdDraftIn {
  keywords: string[];
  notes: string;
  project_ids: number[];
}

export interface JdDraftOut {
  job_id: number;
  /** The assembled JD text. */
  description: string;
  sections: { intro: string; responsibilities: string[]; requirements: string[]; preferred: string[] };
  dropped: { text: string; reason: string }[];
  method: string;
  limited: boolean;
  notice: string;
}
