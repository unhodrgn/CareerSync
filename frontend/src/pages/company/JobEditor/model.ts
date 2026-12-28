import { DEFAULT_LOCALE, type Locale } from '@/components/common/locale';
import type { Category, CriteriaSetOut } from '@/types/criteria';
import type { EmploymentType, JobCreate, JobListItem, JobOut } from '@/types/job';

export const MAX_CRITERIA = 10;
export const WEIGHT_TOTAL = 100;
// After publish only these job fields may change (backend EDITABLE_AFTER_PUBLISH)
export const EDITABLE_AFTER_PUBLISH: (keyof JobCreate)[] = ['deadline', 'location', 'salary_note'];
export const SEGMENT_COLORS = [
  'var(--ds-accent)',
  'var(--ds-match-from)',
  'var(--ds-neutral-dot)',
  'var(--ds-avatar-lavender-fg)',
  'var(--color-seeker-accent)',
  'var(--ds-blue)',
  'var(--ds-avatar-sand-fg)',
  'var(--ds-line-strong)',
  'var(--ds-avatar-rose-fg)',
  'var(--ds-accent-text)',
];

export interface Form {
  title: string;
  employment_type: EmploymentType;
  min_experience_years: string;
  location: string;
  salary_note: string;
  deadline: string;
  description: string;
  /** The language of the AI text for the job (D119); locked after publish. */
  language: Locale;
}

export interface Row {
  key: number;
  id?: number;
  name: string;
  description: string;
  category: Category;
  weight: string;
}

/** What the new-job page hands to the edit page after creating the job (the route changes, the page remounts). */
export interface Handoff {
  rows?: Row[];
  criteriaError?: unknown;
  saved?: boolean;
  /** What the recruiter asked for on the new-job page, to finish once the job exists. */
  then?: 'draft' | 'analyze' | 'publish';
}

export type Confirm = 'close' | 'delete' | 'publish' | 'weights';

export interface StudioBarProps {
  items: JobListItem[];
  selectedId: number | null;
  onSelect: (id: number) => void;
}

let nextKey = 1;
/** A key for a new criterion row (React list key; never sent). */
export const newKey = () => nextKey++;

export const blankForm: Form = {
  title: '',
  employment_type: 'full_time',
  min_experience_years: '',
  location: '',
  salary_note: '',
  deadline: '',
  description: '',
  // A new job starts in the recruiter's UI language (useJobEditor)
  language: DEFAULT_LOCALE,
};

export const formOf = (job: JobOut): Form => ({
  title: job.title,
  employment_type: job.employment_type,
  min_experience_years: job.min_experience_years == null ? '' : String(job.min_experience_years),
  location: job.location,
  salary_note: job.salary_note,
  deadline: job.deadline ?? '',
  description: job.description,
  language: job.language,
});

export const rowsOf = (set: CriteriaSetOut): Row[] =>
  set.items.map((c) => ({
    key: newKey(),
    id: c.id,
    name: c.name,
    description: c.description,
    category: c.category,
    weight: String(c.weight),
  }));

export const bodyOf = (f: Form): JobCreate => ({
  title: f.title.trim(),
  description: f.description,
  employment_type: f.employment_type,
  min_experience_years: f.min_experience_years === '' ? null : Number(f.min_experience_years),
  location: f.location.trim(),
  salary_note: f.salary_note.trim(),
  deadline: f.deadline || null,
  language: f.language,
});

export const sameRows = (a: Row[], b: Row[]) =>
  JSON.stringify(a.map(({ key: _k, ...r }) => r)) === JSON.stringify(b.map(({ key: _k, ...r }) => r));

/**
 * The rows with their weights scaled in proportion to sum to exactly 100, each at least 1 (largest remainders get the
 * leftover points, ties to the earlier row). An empty list stays empty.
 */
export function toHundred(rows: Row[]): Row[] {
  if (rows.length === 0) return rows;
  const raw = rows.map((r) => Math.max(1, Number(r.weight) || 1));
  const sum = raw.reduce((a, b) => a + b, 0);
  const exact = raw.map((v) => (v / sum) * (WEIGHT_TOTAL - rows.length));
  const units = exact.map(Math.floor);
  const remain = WEIGHT_TOTAL - rows.length - units.reduce((a, b) => a + b, 0);
  const order = exact.map((v, i) => ({ i, rem: v - units[i] })).sort((a, b) => b.rem - a.rem || a.i - b.i);
  for (let j = 0; j < remain; j++) units[order[j].i] += 1;
  return rows.map((r, i) => ({ ...r, weight: String(1 + units[i]) }));
}
