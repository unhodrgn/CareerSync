import { t, type MessageKey } from '@/i18n';
import type { ApplicationStatus } from '@/types/application';
import type { Category, Importance } from '@/types/criteria';
import type { EmploymentType, JobStatusName } from '@/types/job';
import type { MatchLevel } from '@/types/recommendation';
import type { OfferStatus } from '@/types/talent';
import { deadlineLabel, experienceLabel } from './format';
import ui from './ui.module.css';

// Small labels for values the API sends as codes (band and importance included, D94), so every visible word goes through t().

const BAND: Record<MatchLevel, { key: MessageKey; data: string }> = {
  very_good: { key: 'band.very', data: 'very' },
  good: { key: 'band.good', data: 'good' },
  reference: { key: 'band.ref', data: 'ref' },
};

/** A band the frontend knows; anything else (missing, null, a value from another backend version) is not shown. */
export function isMatchLevel(value: unknown): value is MatchLevel {
  return typeof value === 'string' && Object.hasOwn(BAND, value);
}

export function bandLabel(level: MatchLevel): string {
  return isMatchLevel(level) ? t(BAND[level].key) : '';
}

const IMPORTANCE: Record<Importance, { key: MessageKey; data: string }> = {
  core: { key: 'importance.core', data: 'core' },
  important: { key: 'importance.important', data: 'important' },
  general: { key: 'importance.normal', data: 'normal' },
};

/** Criterion importance for signed-in seekers (D30): a label, never a number or weight. */
export function ImportanceTag({ level }: { level: Importance }) {
  const item = IMPORTANCE[level];
  return (
    <span className={ui.importance} data-level={item.data}>
      {t(item.key)}
    </span>
  );
}

/** The category name for tight places (score cells, the criteria table): Education without its (major, degree). */
export function categoryShort(category: Category): string {
  return t(category === 'education' ? 'category.educationShort' : `category.${category}`);
}

/** `quiet`: plain muted text, for a category named next to another label (e.g. importance). */
export function CategoryTag({ category, quiet = false }: { category: Category; quiet?: boolean }) {
  return <span className={quiet ? ui.categoryText : ui.tag}>{t(`category.${category}`)}</span>;
}

/** Deadline of a job row: D-n and Closes today carry weight, Open until filled and Closed stay quiet. */
export function Deadline({ job }: { job: { deadline: string | null; expired?: boolean } }) {
  return (
    <span className={ui.deadline} data-open={!job.deadline || job.expired || undefined}>
      {deadlineLabel(job)}
    </span>
  );
}

export function ApplicationStatusTag({ status }: { status: ApplicationStatus }) {
  return (
    <span className={ui.status} data-status={status}>
      {t(`appStatus.${status}`)}
    </span>
  );
}

export function OfferStatusTag({ status }: { status: OfferStatus }) {
  return (
    <span className={ui.status} data-status={status}>
      {t(`offerStatus.${status}`)}
    </span>
  );
}

export function employmentLabel(type: EmploymentType): string {
  return t(`employment.${type}`);
}

/** Job meta line: company · location · employment type · experience (each part only when known). */
export function JobMeta({
  company,
  location,
  employmentType,
  minExperienceYears,
}: {
  company?: string;
  location?: string;
  employmentType?: EmploymentType;
  /** `undefined` = not known for this item (left out); `null` = Entry level. */
  minExperienceYears?: number | null;
}) {
  const parts = [
    location,
    employmentType && employmentLabel(employmentType),
    minExperienceYears !== undefined ? experienceLabel(minExperienceYears) : undefined,
  ].filter((p): p is string => Boolean(p));
  return (
    <span className={ui.meta}>
      {company && <strong>{company}</strong>}
      {parts.map((p, i) => (
        <span key={`${i}-${p}`} className={ui.withIcon}>
          {(company || i > 0) && <span className={ui.sep}>·</span>}
          {p}
        </span>
      ))}
    </span>
  );
}

export function JobStatusTag({ status }: { status: JobStatusName }) {
  return (
    <span className={ui.status} data-status={status}>
      {t(`jobStatus.${status}`)}
    </span>
  );
}

/** Indicator square for one criterion score (company side; seekers see score rings, D42). Strong is 75. */
export function scoreLevel(score: number): 'met' | 'partial' | 'missing' {
  return score >= 75 ? 'met' : score >= 25 ? 'partial' : 'missing';
}

export function ScoreSquare({ score }: { score: number }) {
  return <span className={ui.square} data-level={scoreLevel(score)} aria-hidden="true" />;
}
