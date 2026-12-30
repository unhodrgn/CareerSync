import { getLocaleTag, t } from '@/i18n';

// Date and label helpers shared by the app pages. Dates from the API are `YYYY-MM-DD` (deadline) or ISO datetimes.

const DATE_ONLY = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Local calendar date of an API value; a date-only value is taken as is, not shifted by the time zone. */
function toLocalDate(value: string): Date {
  const m = DATE_ONLY.exec(value);
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : new Date(value);
}

/** Formats a date string using the active UI locale (e.g. `Oct 19, 2026`, `2026년 10월 19일`, `19 thg 10, 2026`). */
export function formatDate(value: string): string {
  return toLocalDate(value).toLocaleDateString(getLocaleTag(), { year: 'numeric', month: 'short', day: 'numeric' });
}

/** Whole days from today to the date (0 = today, negative = past). */
export function daysUntil(value: string): number {
  const d = toLocalDate(value);
  const day = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((day.getTime() - today.getTime()) / 86_400_000);
}

/** Closed · Open until filled · Closes today · D-n */
export function deadlineLabel(job: { deadline: string | null; expired?: boolean }): string {
  if (job.expired) return t('common.closed');
  if (!job.deadline) return t('common.always');
  const d = daysUntil(job.deadline);
  if (d < 0) return t('common.closed');
  return d === 0 ? t('common.dToday') : t('common.dDay', { n: d });
}

/** Closes Jan 17, 2027 · Closed Jan 17, 2027 · Open until filled: a date on a job card always says what it is. */
export function closingLabel(job: { deadline: string | null; expired?: boolean }): string {
  if (!job.deadline) return t('common.always');
  return t(job.expired ? 'm6.jobs.closedOn' : 'm6.jobs.closesOn', { date: formatDate(job.deadline) });
}

/** `min_experience_years`: null or 0 = Entry level. */
export function experienceLabel(years: number | null): string {
  return years == null || years === 0 ? t('common.newcomer') : t('common.years', { n: years });
}

/** 1 yr 3 mo · 2 yr · 5 mo */
export function monthsLabel(months: number): string {
  const y = Math.floor(months / 12);
  const m = months % 12;
  if (y === 0) return t('common.monthsOnly', { m });
  return m === 0 ? t('common.yearsShort', { n: y }) : t('common.months', { y, m });
}
