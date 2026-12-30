import { useMemo, useState } from 'react';
import { generatePath, Link, useLocation } from 'react-router';
import { api } from '@/api/client';
import { useApi } from '@/api/useApi';
import { CompanyMonogram, StatusPill, type PillTone } from '@/components/common/DesignBlocks';
import { formatDate } from '@/components/common/format';
import { EyeIcon, SearchIcon, SparkleIcon, VideoIcon } from '@/components/common/icons';
import { Empty, ErrorPanel, Loading } from '@/components/common/States';
import { APPLICATION_STATUSES, type ApplicationStatus } from '@/types/application';
import { t } from '@/i18n';
import { cameFrom } from '@/routes/cameFrom';
import { paths } from '@/routes/paths';
import w from '@/styles/workspace.module.css';

const STATUS_TONE: Record<ApplicationStatus, PillTone> = {
  submitted: 'blue',
  reviewing: 'amber',
  interview: 'emerald',
  on_hold: 'neutral',
  passed: 'emerald',
  rejected: 'red',
};

/**
 * Seeker Applications table matching ui-design/Job seeker · Applications.png.
 * Strictly follows D43: no match scores are shown on applied jobs.
 */
export default function Applications() {
  const here = useLocation();
  const { state, reload } = useApi(() => api.myApplications(), [], { cacheKey: 'myApplications' });
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('');

  const items = useMemo(() => (state.status === 'ok' ? state.data : []), [state]);
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items.filter((a) => {
      if (statusFilter && a.status !== statusFilter) return false;
      if (q && !a.job_title.toLowerCase().includes(q) && !a.company_name.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [items, query, statusFilter]);

  return (
    <div className={w.page}>
      {state.status === 'loading' && <Loading rows={5} />}
      {state.status === 'error' && <ErrorPanel error={state.error} onRetry={reload} />}
      {state.status === 'ok' &&
        (items.length === 0 ? (
          <Empty
            title={t('apps.empty.title')}
            body={t('apps.empty.body')}
            action={
              <Link to={paths.seeker.jobs} className={w.btnInk}>
                {t('apps.empty.action')}
              </Link>
            }
          />
        ) : (
          <>
            <div className={w.rowBetween} style={{ gap: 12 }}>
              <div className={w.chipRow}>
                <button type="button" className={w.filterPill} data-active={statusFilter === ''} onClick={() => setStatusFilter('')}>
                  {t('m6.apps.all', { n: items.length })}
                </button>
                {APPLICATION_STATUSES.map((st) => {
                  const count = items.filter((a) => a.status === st).length;
                  if (count === 0) return null;
                  return (
                    <button
                      key={st}
                      type="button"
                      className={w.filterPill}
                      data-active={statusFilter === st}
                      onClick={() => setStatusFilter(st)}
                    >
                      {t(`appStatus.${st}`)} ({count})
                    </button>
                  );
                })}
              </div>

              <div className={w.searchRel} style={{ width: 'min(100%, 280px)' }}>
                <SearchIcon width={15} height={15} className={w.searchIconInline} />
                <input
                  type="search"
                  className={w.searchInputPadded}
                  style={{ borderRadius: 999, background: 'var(--ds-surface)', height: 38 }}
                  placeholder={t('m6.apps.searchPlaceholder')}
                  aria-label={t('m6.apps.searchPlaceholder')}
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
              </div>
            </div>

            <section className={w.tableCard}>
              <div className={w.tableWrap}>
                <table className={`${w.dataTable} ${w.responsiveTable}`}>
                  <thead>
                    <tr>
                      <th>{t('apps.col.job')}</th>
                      <th>{t('apps.col.status')}</th>
                      <th>{t('m6.apps.colAppliedOn')}</th>
                      <th style={{ textAlign: 'right' }}>{t('m6.apps.colNextStep')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filtered.map((a) => {
                      const jobUrl = generatePath(paths.jobDetail, { jobId: String(a.job_id) });
                      const prepUrl = generatePath(paths.seeker.jobPrep, { jobId: String(a.job_id) });
                      const interviewUrl = `${paths.seeker.interviews}?jobId=${a.job_id}`;
                      const isInterview = a.status === 'interview';
                      return (
                        <tr key={a.id}>
                          <td data-label={t('apps.col.job')}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                              <span className={w.roleAvatar}>
                                <CompanyMonogram name={a.company_name} size={36} />
                              </span>
                              <div>
                                <Link
                                  to={jobUrl}
                                  state={cameFrom(here)}
                                  style={{ fontWeight: 700, color: 'var(--ds-ink)', textDecoration: 'none' }}
                                >
                                  {a.job_title}
                                </Link>
                                <div style={{ fontSize: 12, color: 'var(--ds-muted)' }}>{a.company_name}</div>
                              </div>
                            </div>
                          </td>
                          <td data-label={t('apps.col.status')}>
                            <StatusPill tone={STATUS_TONE[a.status]}>{t(`appStatus.${a.status}`)}</StatusPill>
                          </td>
                          <td
                            data-label={t('m6.apps.colAppliedOn')}
                            style={{ color: 'var(--ds-muted)', fontSize: 13, whiteSpace: 'nowrap' }}
                          >
                            {formatDate(a.created_at)}
                          </td>
                          <td data-label={t('m6.apps.colNextStep')} style={{ textAlign: 'right' }}>
                            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                              <Link
                                to={isInterview ? interviewUrl : prepUrl}
                                className={isInterview ? `${w.btnEmeraldSoft} ${w.btnSm}` : `${w.btnOutline} ${w.btnSm}`}
                                style={{ minWidth: 156 }}
                              >
                                {isInterview ? <VideoIcon width={14} height={14} /> : <SparkleIcon width={14} height={14} />}
                                {isInterview ? t('m6.apps.practiceInterview') : t('m6.apps.prepare')}
                              </Link>
                              <Link
                                to={jobUrl}
                                state={cameFrom(here)}
                                className={`${w.btnOutline} ${w.btnIcon}`}
                                aria-label={t('m6.apps.viewJob')}
                                title={t('m6.apps.viewJob')}
                              >
                                <EyeIcon width={15} height={15} />
                              </Link>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div style={{ fontSize: 12.5, color: 'var(--ds-muted)' }}>
                {t('m6.apps.footerNote', { shown: filtered.length, total: items.length })}
              </div>
            </section>
          </>
        ))}
    </div>
  );
}
