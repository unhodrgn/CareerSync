import { useMemo, useState } from 'react';
import { generatePath, Link } from 'react-router';
import { api } from '@/api/client';
import { useApi } from '@/api/useApi';
import { CompanyMonogram, StatusPill, type PillTone } from '@/components/common/DesignBlocks';
import { formatDate } from '@/components/common/format';
import { CalendarIcon, DocumentIcon, EyeIcon, MessageIcon, SearchIcon } from '@/components/common/icons';
import { Empty, ErrorPanel, Loading } from '@/components/common/States';
import { APPLICATION_STATUSES, type ApplicationStatus } from '@/types/application';
import { t } from '@/i18n';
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
  const { state, reload } = useApi(() => api.myApplications(), []);
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('');

  const items = state.status === 'ok' ? state.data : [];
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
      <div className={w.pageToolbar}>
        <Link to={paths.seeker.offers} className={w.btnOutline}>
          {t('m6.nav.offers')}
        </Link>
        <Link to={paths.seeker.jobs} className={w.btnOutline}>
          {t('m6.nav.aiJobs')}
        </Link>
      </div>

      {state.status === 'loading' && <Loading rows={5} />}
      {state.status === 'error' && <ErrorPanel error={state.error} onRetry={reload} />}
      {state.status === 'ok' && (
        items.length === 0 ? (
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
          <section className={w.tableCard}>
            <div style={{ display: 'grid', gap: 12 }}>
              <div className={w.searchRel} style={{ width: 'min(100%, 320px)' }}>
                <SearchIcon width={15} height={15} className={w.searchIconInline} />
                <input
                  type="search"
                  className={w.searchInputPadded}
                  style={{ borderRadius: 999, background: 'var(--ds-surface)' }}
                  placeholder={t('m6.apps.searchPlaceholder')}
                  aria-label={t('m6.apps.searchPlaceholder')}
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
              </div>

              <div className={w.chipRow}>
                <button
                  type="button"
                  className={w.filterPill}
                  data-active={statusFilter === ''}
                  onClick={() => setStatusFilter('')}
                >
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
            </div>

            <div className={w.tableWrap}>
              <table className={`${w.dataTable} ${w.responsiveTable}`}>
                <thead>
                  <tr>
                    <th>{t('apps.col.job')}</th>
                    <th>{t('apps.col.status')}</th>
                    <th>{t('m6.apps.colAppliedOn')}</th>
                    <th>{t('m6.apps.colNextStep')}</th>
                    <th>{t('m6.apps.colActions')}</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((a) => {
                    const jobUrl = generatePath(paths.jobDetail, { jobId: String(a.job_id) });
                    const prepUrl = generatePath(paths.seeker.jobPrep, { jobId: String(a.job_id) });
                    const interviewUrl = `${paths.seeker.interviews}?jobId=${a.job_id}`;
                    return (
                      <tr key={a.id}>
                        <td data-label={t('apps.col.job')}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                            <CompanyMonogram name={a.company_name} size={36} />
                            <div>
                              <Link to={jobUrl} style={{ fontWeight: 700, color: 'var(--ds-ink)', textDecoration: 'none' }}>
                                {a.job_title}
                              </Link>
                              <div style={{ fontSize: 12, color: 'var(--ds-muted)' }}>{a.company_name}</div>
                            </div>
                          </div>
                        </td>
                        <td data-label={t('apps.col.status')}>
                          <StatusPill tone={STATUS_TONE[a.status]}>{t(`appStatus.${a.status}`)}</StatusPill>
                        </td>
                        <td data-label={t('m6.apps.colAppliedOn')}>{formatDate(a.created_at)}</td>
                        <td data-label={t('m6.apps.colNextStep')}>
                          <Link
                            to={a.status === 'interview' ? interviewUrl : prepUrl}
                            className={`${w.btnOutline} ${w.btnSm}`}
                            style={{ color: 'var(--ds-accent-text)' }}
                          >
                            <CalendarIcon width={13} height={13} />
                            {a.status === 'interview' ? t('m6.apps.practiceInterview') : t('m6.apps.prepare')}
                          </Link>
                        </td>
                        <td data-label={t('m6.apps.colActions')}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 10, color: 'var(--ds-muted)' }}>
                            <Link to={jobUrl} aria-label={t('m6.apps.viewJob')} title={t('m6.apps.viewJob')}>
                              <EyeIcon width={16} height={16} />
                            </Link>
                            <Link to={prepUrl} aria-label={t('m6.apps.openPrep')} title={t('m6.apps.openPrep')}>
                              <DocumentIcon width={16} height={16} />
                            </Link>
                            <Link to={interviewUrl} aria-label={t('m6.apps.practiceInterview')} title={t('m6.apps.practiceInterview')}>
                              <MessageIcon width={16} height={16} />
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
        )
      )}
    </div>
  );
}
