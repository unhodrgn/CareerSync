export type ResearchCondition = 'met' | 'not_met' | 'unknown' | 'no_required';
export type ResearchCriterion = {
  id: string; name: string; description: string; category: string;
  weight: number; required: boolean; evidence_only: boolean;
};
export type ResearchRow = {
  criterion_id: string; name: string; weight: number; required: boolean;
  condition: ResearchCondition; evidence_level: string; score: number; contribution: number;
  related_months: number | null; reason: string; quotes: { text: string; exact: boolean }[];
  verify: string[]; flags: string[];
};
export type ResearchStructure = {
  criterion_id: string; requirement: string; jd_quotes: string[];
  cv_evidence: { quote: string; interpretation: string; polarity: string }[];
  uncertainty: string;
};
export type ResearchQuestion = {
  criterion_id: string; criterion_name: string; depth: 1 | 2 | 3;
  question: string; intent: string; cv_quote: string | null; target: string;
  quote_exact: boolean | null; assessment_verify: string[];
};
export type ResearchResult = {
  id: string; mode: 'recorded' | 'live'; method: string; model: string; effort: string;
  elapsed_seconds: number; input_sha256: string; assessment_sha256: string;
  fingerprints: string[]; cv: string; structure: ResearchStructure[];
  assessment: ResearchRow[]; fit: number; qualification: ResearchCondition;
  warnings: string[]; questions: ResearchQuestion[];
};
export type ResearchState = {
  title: string; jd: string; criteria: ResearchCriterion[]; reference_date: string;
  source_run: string; source_archive_sha256: string; protocol_sha256: string; permission: string;
  recorded: ResearchResult[]; live: ResearchResult[]; attempted: string[]; live_allowed: boolean;
};
