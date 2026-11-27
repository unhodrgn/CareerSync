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
      <header className={w.head}>
        <div>
          <h1 className={w.title}>Applications</h1>
          <p className={w.subtitle}>
            {items.length} applications sent · {items.filter((a) => a.status === 'interview').length} in interview stage
          </p>
        </div>
        <div className={w.headActions}>
          <Link to={paths.seeker.offers} className={w.btnOutline}>
            Received offers
          </Link>
          <Link to={paths.seeker.jobs} className={w.btnOutline}>
            AI Jobs
          </Link>
        </div>
      </header>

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
            <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
              <div style={{ position: 'relative', width: 280 }}>
                <SearchIcon width={15} height={15} style={{ position: 'absolute', left: 12, top: 11, color: 'var(--ds-muted)' }} />
                <input
                  type="search"
                  className={w.filterInput}
                  style={{ paddingLeft: 34, borderRadius: 999, background: '#ffffff' }}
                  placeholder="Search applications"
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
                  All ({items.length})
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
              <table className={w.dataTable}>
                <thead>
                  <tr>
                    <th>Jobs</th>
                    <th>Status</th>
                    <th>Applied On</th>
                    <th>Next Step</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((a) => {
                    const jobUrl = generatePath(paths.jobDetail, { jobId: String(a.job_id) });
                    const prepUrl = generatePath(paths.seeker.jobPrep, { jobId: String(a.job_id) });
                    const interviewUrl = `${paths.seeker.interviews}?jobId=${a.job_id}`;
                    return (
                      <tr key={a.id}>
                        <td>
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
                        <td>
                          <StatusPill tone={STATUS_TONE[a.status]}>{t(`appStatus.${a.status}`)}</StatusPill>
                        </td>
                        <td>{formatDate(a.created_at)}</td>
                        <td>
                          <Link
                            to={a.status === 'interview' ? interviewUrl : prepUrl}
                            className={w.btnOutline}
                            style={{ height: 32, padding: '0 12px', fontSize: 12.5, color: 'var(--ds-blue-text)' }}
                          >
                            <CalendarIcon width={13} height={13} />
                            {a.status === 'interview' ? 'Practice interview' : 'Prepare'}
                          </Link>
                        </td>
                        <td>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 10, color: 'var(--ds-muted)' }}>
                            <Link to={jobUrl} aria-label="View job" title="View job">
                              <EyeIcon width={16} height={16} />
                            </Link>
                            <Link to={prepUrl} aria-label="Open prep" title="Skill roadmap & questions">
                              <DocumentIcon width={16} height={16} />
                            </Link>
                            <Link to={interviewUrl} aria-label="Practice interview" title="Practice AI interview">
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
              Showing {filtered.length} of {items.length} · Status changes only when a recruiter updates it (D43: no match scores on applied roles)
            </div>
          </section>
        )
      )}
    </div>
  );
}
