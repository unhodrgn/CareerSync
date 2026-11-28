import type { MouseEventHandler, ReactNode } from 'react';
import { Link } from 'react-router';
import { CompanyMonogram } from '@/components/common/DesignBlocks';
import { experienceLabel, formatDate } from '@/components/common/format';
import {
  BookmarkFilledIcon,
  BookmarkIcon,
  CheckIcon,
  SparkleIcon,
  UserIcon,
} from '@/components/common/icons';
import { employmentLabel } from '@/components/common/Labels';
import { cx } from '@/components/common/Page';
import { GateTag, hasGate } from '@/components/common/RequiredGate';
import { useSavedJobs } from '@/components/common/savedJobs';
import { t } from '@/i18n';
import w from '@/styles/workspace.module.css';
import type { RequiredGateOut } from '@/types/gate';
import type { EmploymentType } from '@/types/job';
import type { MatchScores } from '@/types/recommendation';
import { isScore } from './Match';
import c from './jobCard.module.css';

interface JobCardJob {
  id?: number;
  title: string;
  company_name: string;
  location: string;
  employment_type: EmploymentType;
  min_experience_years?: number | null;
  deadline: string | null;
  expired?: boolean;
  published_at?: string | null;
  applicant_count?: number;
}

export default function JobCard({
  to, job, scores, actions, gate, selected, onOpen,
}: {
  to: string;
  job: JobCardJob;
  scores?: MatchScores | null;
  actions?: ReactNode;
  gate?: RequiredGateOut | null;
  selected?: boolean;
  browse?: boolean;
  onOpen?: MouseEventHandler<HTMLAnchorElement>;
}) {
  const { isSaved, toggleSave } = useSavedJobs();
  const saved = job.id !== undefined ? isSaved(job.id) : false;
  const hasScore = scores != null && isScore(scores.match_score);
  const dateText = job.deadline
    ? formatDate(job.deadline)
    : job.published_at
      ? formatDate(job.published_at)
      : t('m6.dash.open');

  return (
    <li className={w.roleCard} data-selected={selected || undefined}>
      <div className={w.roleTop}>
        <div className={w.roleTopLeft}>
          <span className={w.roleAvatar}>
            <CompanyMonogram name={job.company_name} size={40} />
          </span>
          <span className={w.roleDatePill}>{dateText}</span>
        </div>
        {job.id !== undefined && (
          <button
            type="button"
            onClick={() => toggleSave(job.id!)}
            aria-label={saved ? t('m6.jobs.removeBookmark') : t('m6.jobs.saveBookmark')}
            className={w.roleBookmark}
          >
            {saved ? <BookmarkFilledIcon width={15} height={15} /> : <BookmarkIcon width={15} height={15} />}
          </button>
        )}
      </div>

      <div className={w.roleBody}>
        <div className={w.roleCompanyRow}>
          <span className={w.roleCompany}>{job.company_name}</span>
          <span className={w.roleVerified} aria-hidden="true">
            <CheckIcon width={9} height={9} />
          </span>
        </div>
        <h3 className={w.roleTitle}>{job.title}</h3>
        <div className={w.roleTags}>
          <span>{employmentLabel(job.employment_type)}</span>
          {job.location && <span>{job.location}</span>}
          {job.min_experience_years !== undefined && (
            <span>{experienceLabel(job.min_experience_years)}</span>
          )}
        </div>
        {hasGate(gate) && (
          <div>
            <GateTag status={gate.status} />
          </div>
        )}
      </div>

      <div className={w.roleFoot}>
        <div className={w.roleMetrics}>
          <span className={w.roleMetric} title={t('m6.nav.candidates')}>
            <UserIcon width={14} height={14} aria-hidden="true" />
            {job.applicant_count ?? 0}
          </span>
          {hasScore && (
            <span className={w.roleMetric}>
              <SparkleIcon width={14} height={14} aria-hidden="true" />
              {Math.floor(scores.match_score)}
              {t('match.points')}
            </span>
          )}
        </div>
        <div className={c.actions}>
          {actions}
          <Link
            to={to}
            className={w.roleDetailsBtn}
            aria-label={t('jobs.detailsFor', { title: job.title })}
            aria-current={selected || undefined}
            onClick={onOpen}
          >
            {t('m6.dash.details')}
          </Link>
        </div>
      </div>
    </li>
  );
}

export function JobCardList({ children, label, grid = false, count }: { children: ReactNode; label: string; grid?: boolean; count?: number }) {
  return <ul className={cx(c.list, grid && c.grid, grid && count === 2 && c.two)} aria-label={label}>{children}</ul>;
}
