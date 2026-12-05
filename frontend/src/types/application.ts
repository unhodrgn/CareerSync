// Mirrors backend/app/schemas/application.py.
import type { GateStatusT, RequiredGateOut } from './gate';

export type ApplicationStatus = 'submitted' | 'reviewing' | 'interview' | 'on_hold' | 'passed' | 'rejected';
export type EvaluationStatus = 'pending' | 'done' | 'failed';

export const APPLICATION_STATUSES: ApplicationStatus[] = ['submitted', 'reviewing', 'interview', 'on_hold', 'passed', 'rejected'];

export interface ApplicationOut {
  id: number;
  job_id: number;
  job_title: string;
  company_name: string;
  status: ApplicationStatus;
  evaluation_status: EvaluationStatus | null;
  created_at: string;
}

// Recruiter side

export interface CriterionBrief {
  id: number;
  name: string;
  category: string;
  /** Effective weight used for Fit (criteria a newer blocklist blocks are left out and the rest rescaled). */
  weight: number;
}

export interface ScoreBrief {
  criterion_id: number;
  score: number;
}

export interface ApplicantRow {
  application_id: number;
  /** null while the evaluation is pending or failed. */
  rank: number | null;
  name: string;
  email: string;
  status: ApplicationStatus;
  applied_at: string;
  experience_months: number;
  evaluation_status: EvaluationStatus;
  fit: number | null;
  /** Criteria scored at or above the strong level (75). */
  strong_count: number;
  scores: ScoreBrief[];
  /** Required criteria gate (D50): a label only; it never removes, re-ranks or changes an applicant. */
  required_gate?: RequiredGateOut | null;
}

export interface ExcludedBrief {
  id: number;
  name: string;
}

export interface ApplicantList {
  job_id: number;
  job_title: string;
  criteria: CriterionBrief[];
  excluded_criteria: ExcludedBrief[];
  /** Applicants before the quick filters; ranks are over all of them (D22). */
  total_count: number;
  /** After the quick filters, before paging. */
  filtered_count: number;
  /** Evaluations still running among all applicants. */
  pending_count: number;
  limit: number | null;
  offset: number;
  items: ApplicantRow[];
  notice: string;
}

export interface ApplicantFilters {
  status?: ApplicationStatus[];
  min_fit?: number;
  evaluation_status?: EvaluationStatus;
  /** Required criteria gate (D50): filters the shown list only. */
  required_gate?: GateStatusT;
  /** Page size; omitted: every applicant. */
  limit?: number;
  offset?: number;
}

export interface CriterionEvaluation {
  criterion_id: number;
  name: string;
  description: string;
  category: string;
  weight: number;
  score: number;
  /** Nearest of 0, 25, 50, 75, 100. */
  level: number;
  reason: string;
  evidence: string[];
  method: string;
  /** Unrounded points from this criterion under the weights used for this response’s Fit. */
  fit_contribution?: number | null;
  direct_skill_basis?: {
    skills: { skill: string; entries: string[]; score: number; match: 'direct' | 'related' | 'missing'; related_skill: string | null }[];
    base: number;
    bonus: number;
    cap: number;
  } | null;
}

export interface EvaluationOut {
  application_id: number;
  job_id: number;
  name: string;
  status: EvaluationStatus;
  error: string;
  fit: number | null;
  summary: string;
  items: CriterionEvaluation[];
  excluded_criteria: ExcludedBrief[];
  llm_model: string;
  embedding_model: string;
  prompt_version: string;
  finished_at: string | null;
  /** Required criteria gate (D50), the full result. */
  required_gate?: RequiredGateOut | null;
  notice: string;
}
