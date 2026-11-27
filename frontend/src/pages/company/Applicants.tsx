import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { generatePath, Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { api } from '@/api/client';
import { useApi } from '@/api/useApi';
import { AiBusy } from '@/components/common/Ai';
import { AiNotice } from '@/components/common/AiNotice';
import { InitialsAvatar, ScoreRing, StatusPill, type PillTone } from '@/components/common/DesignBlocks';
import { formatDate } from '@/components/common/format';
import { RefreshIcon, SearchIcon } from '@/components/common/icons';
import { applicantExperience, GateTag, hasGate } from '@/components/common/RequiredGate';
import { PageHead } from '@/components/common/Page';
import { Empty, ErrorPanel, Loading } from '@/components/common/States';
import ui from '@/components/common/ui.module.css';
import ApplicantDetail, { type DetailFocus } from '@/components/company/ApplicantDetail';
import JobHeader from '@/components/company/JobHeader';
import { t } from '@/i18n';
import { paths } from '@/routes/paths';
import { useDocumentTitle } from '@/routes/title';
import w from '@/styles/workspace.module.css';
import { APPLICATION_STATUSES, type ApplicantList, type ApplicationStatus, type EvaluationStatus } from '@/types/application';
import { GATE_STATUSES, type GateStatusT } from '@/types/gate';

const MIN_FITS = [60, 70, 80];
const EVAL_STATUSES: EvaluationStatus[] = ['done', 'pending', 'failed'];

const APP_TONE: Record<ApplicationStatus, PillTone> = {
  submitted: 'blue',
  reviewing: 'amber',
  interview: 'emerald',
  on_hold: 'neutral',
  passed: 'emerald',
  rejected: 'red',
};

export function topRankedPair(data: ApplicantList) {
  const first = data.items.find((row) => row.rank === 1 && row.evaluation_status === 'done' && row.fit !== null);
  const second = data.items.find((row) => row.rank === 2 && row.evaluation_status === 'done' && row.fit !== null);
  return first && second ? ([first, second] as const) : null;
}

/**
 * Recruiter · Candidates table matching ui-design/Recruiter · Candidates.png.
 * Supports both /company/jobs/:jobId/applicants and /company/candidates-list (auto-loads active job + job switcher).
 * Preserves all D50 required-gate invariants: gateFilter is sent to api.applicants() and never sorted/filtered on client.
 */
export default function Applicants() {
  const { jobId } = useParams();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const routeJobId = jobId ? Number(jobId) : Number(params.get('jobId')) || null;

  const jobs = useApi(() => api.myJobs(), []);
  const activeJobs = useMemo(
    () => (jobs.state.status === 'ok' ? jobs.state.data.filter((j) => j.status === 'published' || j.status === 'closed') : []),
    [jobs.state],
  );
  const effectiveId = routeJobId ?? activeJobs[0]?.id ?? null;

  if (!routeJobId && jobs.state.status === 'loading') {
    return (
      <div className={w.page}>
        <Loading rows={6} />
      </div>
    );
  }
  if (!routeJobId && jobs.state.status === 'error') {
    return (
      <div className={w.page}>
        <ErrorPanel error={jobs.state.error} onRetry={jobs.reload} />
      </div>
    );
  }
  if (effectiveId === null) {
    return (
      <div className={w.page}>
        <div className={w.head}>
          <div>
            <h1 className={w.title}>Candidates</h1>
            <p className={w.subtitle}>Review applications and inspect AI evaluations.</p>
          </div>
        </div>
        <Empty
          title="No published role yet"
          body="Publish a job posting first so candidates can apply and appear in your screening table."
          action={<Link to={paths.company.jobNew} className={w.btnInk}>Create new job</Link>}
        />
      </div>
    );
  }

  return (
    <ApplicantsForJob
      key={effectiveId}
      id={effectiveId}
      standalone={!jobId}
      activeJobs={activeJobs}
      onSwitchJob={(nextId) => {
        if (jobId) navigate(generatePath(paths.company.applicants, { jobId: String(nextId) }));
        else setParams({ jobId: String(nextId) }, { replace: true });
      }}
    />
  );
}

function ApplicantsForJob({
  id,
  standalone,
  activeJobs,
  onSwitchJob,
}: {
  id: number;
  standalone: boolean;
  activeJobs: { id: number; title: string; status: string }[];
  onSwitchJob: (nextId: number) => void;
}) {
  const job = useApi(() => api.job(id), [id]);
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<ApplicationStatus[]>([]);
  const [minFit, setMinFit] = useState<number | undefined>(undefined);
  const [evalFilter, setEvalFilter] = useState<EvaluationStatus | undefined>(undefined);
  // Required criteria gate (D50): filters the shown list on the server only; never removed or sorted client-side
  const [gateFilter, setGateFilter] = useState<GateStatusT | undefined>(undefined);
  const list = useApi(
    () => api.applicants(id, { status: statusFilter, min_fit: minFit, evaluation_status: evalFilter, required_gate: gateFilter }),
    [id, statusFilter.join(','), minFit, evalFilter, gateFilter],
  );
  const comparisonList = useApi(() => api.applicants(id), [id]);
  const [params, setParams] = useSearchParams();
  const selected = Number(params.get('selected')) || null;
  const select = (applicationId: number) => {
    const next = new URLSearchParams(params);
    next.set('selected', String(applicationId));
    setParams(next, { replace: true });
  };

  if (job.state.status === 'loading') {
    return (
      <div className={w.page}>
        <Loading rows={8} />
      </div>
    );
  }
  if (job.state.status === 'error') {
    return (
      <div className={w.page}>
        <PageHead title={t('page.company.applicants.title')} back={{ to: paths.company.jobs, label: t('jobTabs.back') }} />
        <ErrorPanel error={job.state.error} onRetry={job.reload} />
      </div>
    );
  }

  const gated = (job.state.data.min_experience_years ?? 0) > 0;
  const filtered = statusFilter.length > 0 || minFit !== undefined || evalFilter !== undefined || gateFilter !== undefined;

  return (
    <div className={w.page}>
      {standalone ? (
        <div className={w.head}>
          <div>
            <h1 className={w.title}>Candidates</h1>
            <p className={w.subtitle}>Review applicants ranked by AI Fit, inspect CV quotes, and decide shortlist stage.</p>
          </div>
          <div className={w.headActions}>
            {activeJobs.length > 0 && (
              <select
                className={w.filterSelect}
                style={{ minWidth: 220 }}
                aria-label="Select job"
                value={id}
                onChange={(e) => onSwitchJob(Number(e.target.value))}
              >
                {activeJobs.map((j) => (
                  <option key={j.id} value={j.id}>
                    {j.title}
                  </option>
                ))}
              </select>
            )}
            <Link to={paths.company.criteria} className={w.btnOutline}>
              Edit criteria
            </Link>
          </div>
        </div>
      ) : (
        <JobHeader job={job.state.data} />
      )}

      {/* Compare banner + Refresh */}
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <h2 style={{ margin: 0, fontSize: 17, fontWeight: 700 }}>{job.state.data.title}</h2>
          <span className={w.pillMetaGray}>{job.state.data.criteria_count} criteria</span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          {comparisonList.state.status === 'ok' && comparisonList.state.data.job_id === id && topRankedPair(comparisonList.state.data) ? (
            <Link className={w.btnInk} style={{ height: 34, padding: '0 14px', fontSize: 12.5 }} to={generatePath(paths.company.applicantComparison, { jobId: String(id) })}>
              {t('compare.title')}
            </Link>
          ) : (
            <span style={{ fontSize: 12.5, color: 'var(--ds-muted)' }}>
              {t(comparisonList.state.status === 'loading' ? 'compare.checking' : comparisonList.state.status === 'error' ? 'compare.unavailable' : 'compare.notEnough')}
            </span>
          )}
        </div>
      </div>

      {/* M6 Filter Bar */}
      <div className={w.filterBar} style={{ gridTemplateColumns: '1.3fr repeat(3, minmax(0, 1fr)) auto' }}>
        <div className={w.filterField}>
          <span className={w.filterLabel}>Search candidate</span>
          <div style={{ position: 'relative' }}>
            <SearchIcon width={14} height={14} style={{ position: 'absolute', left: 11, top: 12, color: 'var(--ds-muted)' }} />
            <input
              type="search"
              className={w.filterInput}
              style={{ paddingLeft: 32 }}
              value={query}
              placeholder="Name or email..."
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
        </div>

        <label className={w.filterField}>
          <span className={w.filterLabel}>{t('apl.filter.minFit')}</span>
          <select className={w.filterSelect} value={minFit ?? ''} onChange={(e) => setMinFit(e.target.value ? Number(e.target.value) : undefined)}>
            <option value="">{t('apl.filter.all')}</option>
            {MIN_FITS.map((n) => (
              <option key={n} value={n}>
                {t('apl.filter.minFitValue', { n })}
              </option>
            ))}
          </select>
        </label>

        <label className={w.filterField}>
          <span className={w.filterLabel}>{t('apl.filter.eval')}</span>
          <select className={w.filterSelect} value={evalFilter ?? ''} onChange={(e) => setEvalFilter((e.target.value || undefined) as EvaluationStatus | undefined)}>
            <option value="">{t('apl.filter.all')}</option>
            {EVAL_STATUSES.map((x) => (
              <option key={x} value={x}>
                {t(`evalStatus.${x}`)}
              </option>
            ))}
          </select>
        </label>

        {gated ? (
          <label className={w.filterField}>
            <span className={w.filterLabel}>{t('gate.filter')}</span>
            <select className={w.filterSelect} value={gateFilter ?? ''} onChange={(e) => setGateFilter((e.target.value || undefined) as GateStatusT | undefined)}>
              <option value="">{t('apl.filter.all')}</option>
              {GATE_STATUSES.map((x) => (
                <option key={x} value={x}>
                  {t(`gate.status.${x}`)}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <div />
        )}

        {filtered && (
          <button
            type="button"
            className={w.btnOutline}
            style={{ height: 38, padding: '0 14px', fontSize: 12.5 }}
            onClick={() => (setStatusFilter([]), setMinFit(undefined), setEvalFilter(undefined), setGateFilter(undefined), setQuery(''))}
          >
            {t('apl.filter.reset')}
          </button>
        )}
      </div>

      {/* Stage status pills */}
      <div className={w.chipRow} role="group" aria-label={t('apl.filter.status')}>
        {APPLICATION_STATUSES.map((x) => {
          const active = statusFilter.includes(x);
          return (
            <button
              key={x}
              type="button"
              className={w.filterPill}
              data-active={active}
              aria-pressed={active}
              onClick={() => setStatusFilter((f) => (f.includes(x) ? f.filter((y) => y !== x) : [...f, x]))}
            >
              {t(`appStatus.${x}`)}
            </button>
          );
        })}
      </div>

      {list.state.status === 'loading' && <Loading rows={6} />}
      {list.state.status === 'error' && <ErrorPanel error={list.state.error} onRetry={list.reload} />}
      {list.state.status === 'ok' && (
        <Board
          data={list.state.data}
          query={query}
          selected={selected}
          onSelect={select}
          onRefresh={() => {
            list.reload();
            comparisonList.reload();
          }}
          setData={list.setData}
          filtered={filtered}
          gated={gated}
        />
      )}
    </div>
  );
}

function Board({
  data,
  query,
  selected,
  onSelect,
  onRefresh,
  setData,
  filtered,
  gated,
}: {
  data: ApplicantList;
  query: string;
  selected: number | null;
  onSelect: (id: number) => void;
  onRefresh: () => void;
  setData: (d: ApplicantList) => void;
  filtered: boolean;
  gated: boolean;
}) {
  const q = query.trim().toLowerCase();
  const items = q
    ? data.items.filter((r) => r.name.toLowerCase().includes(q) || r.email.toLowerCase().includes(q))
    : data.items;

  const index = items.findIndex((r) => r.application_id === selected);
  const current = index >= 0 ? items[index] : null;
  useDocumentTitle(current?.name, 'page.company.applicantDetail.title');
  const rowRefs = useRef(new Map<number, HTMLTableRowElement>());
  const requests = useRef(0);
  const [focusRequest, setFocusRequest] = useState<(DetailFocus & { id: number }) | null>(null);
  const [announce, setAnnounce] = useState('');

  const firstId = items[0]?.application_id;
  useEffect(() => {
    if (index < 0 && firstId !== undefined) onSelect(firstId);
  }, [index, firstId, onSelect]);

  if (data.total_count === 0) return <Empty title={t('apl.empty.title')} body={t('apl.empty.body')} />;

  const openRow = (applicationId: number) => {
    onSelect(applicationId);
    setFocusRequest({ id: applicationId, target: 'heading', n: ++requests.current });
  };

  const step = (to: number, via: 'prev' | 'next') => {
    const next = items[to];
    if (!next) return;
    onSelect(next.application_id);
    setFocusRequest({ id: next.application_id, target: via, n: ++requests.current });
    setAnnounce(t('apl.nav.announce', { position: to + 1, name: next.name }));
  };

  const onRowKey = (e: KeyboardEvent<HTMLTableRowElement>, rowIndex: number, applicationId: number) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      openRow(applicationId);
    } else if (e.key === 'ArrowDown' && rowIndex + 1 < items.length) {
      e.preventDefault();
      const next = items[rowIndex + 1];
      onSelect(next.application_id);
      rowRefs.current.get(next.application_id)?.focus();
    } else if (e.key === 'ArrowUp' && rowIndex > 0) {
      e.preventDefault();
      const prev = items[rowIndex - 1];
      onSelect(prev.application_id);
      rowRefs.current.get(prev.application_id)?.focus();
    }
  };

  const pendingCount = data.items.filter((x) => x.evaluation_status === 'pending').length;

  return (
    <div style={{ display: 'grid', gap: 18 }}>
      <section className={w.tableCard} aria-label={t('page.company.applicants.title')}>
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
          <div>
            <strong style={{ fontSize: 15 }}>
              {filtered ? t('apl.total', { shown: items.length, total: data.total_count }) : `${items.length} applicants`}
            </strong>
            <div style={{ marginTop: 4 }}>
              <AiNotice notice={data.notice} />
            </div>
          </div>
          {pendingCount > 0 && (
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
              <AiBusy as="span">
                {pendingCount} analysis in progress
              </AiBusy>
              <button type="button" className={w.btnOutline} style={{ height: 32, padding: '0 12px', fontSize: 12 }} onClick={onRefresh}>
                <RefreshIcon width={14} height={14} /> {t('common.refresh')}
              </button>
            </div>
          )}
        </div>

        {items.length === 0 ? (
          <Empty title={t('apl.noMatch')} />
        ) : (
          <div className={w.tableWrap}>
            <table className={w.dataTable}>
              <thead>
                <tr>
                  <th>{t('apl.col.rank')}</th>
                  <th>{t('apl.col.name')}</th>
                  <th>Experience</th>
                  <th>{t('apl.col.status')}</th>
                  <th>{t('apl.col.date')}</th>
                  <th>{t('apl.col.fit')}</th>
                  {gated && <th>{t('gate.col')}</th>}
                  <th />
                </tr>
              </thead>
              <tbody>
                {items.map((a, i) => {
                  const active = current?.application_id === a.application_id;
                  return (
                    <tr
                      key={a.application_id}
                      ref={(el) => {
                        if (el) rowRefs.current.set(a.application_id, el);
                        else rowRefs.current.delete(a.application_id);
                      }}
                      tabIndex={0}
                      aria-selected={active}
                      style={{
                        background: active ? '#f2fbf7' : undefined,
                        cursor: 'pointer',
                      }}
                      onClick={() => openRow(a.application_id)}
                      onKeyDown={(e) => onRowKey(e, i, a.application_id)}
                    >
                      <td style={{ fontWeight: 700, color: 'var(--ds-muted)' }}>#{a.rank ?? '—'}</td>
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                          <InitialsAvatar name={a.name} size={34} />
                          <div>
                            <div style={{ fontWeight: 600 }}>{a.name}</div>
                            <div style={{ fontSize: 12, color: 'var(--ds-muted)' }}>{a.email}</div>
                          </div>
                        </div>
                      </td>
                      <td>
                        {a.evaluation_status === 'done' ? applicantExperience(a.experience_months, a.required_gate) : '—'}
                      </td>
                      <td>
                        <StatusPill tone={APP_TONE[a.status]}>{t(`appStatus.${a.status}`)}</StatusPill>
                      </td>
                      <td style={{ color: 'var(--ds-muted)' }}>{a.applied_at ? formatDate(a.applied_at) : '—'}</td>
                      <td>
                        {a.fit !== null ? (
                          <ScoreRing score={a.fit} size={38} stroke={3.5} colorMode="emerald" />
                        ) : a.evaluation_status === 'pending' ? (
                          <AiBusy as="span">{t('evalStatus.pending')}</AiBusy>
                        ) : (
                          <span className={ui.caption}>{t(`evalStatus.${a.evaluation_status}`)}</span>
                        )}
                      </td>
                      {gated && (
                        <td>
                          {hasGate(a.required_gate) ? <GateTag status={a.required_gate.status} short /> : <span className={ui.muted}>—</span>}
                        </td>
                      )}
                      <td style={{ textAlign: 'right' }}>
                        <button
                          type="button"
                          className={active ? w.btnEmerald : w.btnOutline}
                          style={{ height: 30, padding: '0 12px', fontSize: 12 }}
                          aria-label={t('apl.openFor', { name: a.name })}
                          onClick={(event) => {
                            event.stopPropagation();
                            openRow(a.application_id);
                          }}
                        >
                          {t('apl.open')}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {data.excluded_criteria.length > 0 && (
          <p className={ui.caption}>
            {t('apl.detail.excluded', { names: data.excluded_criteria.map((c) => c.name).join(', ') })}
          </p>
        )}
      </section>

      {current ? (
        <ApplicantDetail
          key={current.application_id}
          row={current}
          jobId={data.job_id}
          criteriaCount={data.criteria.length}
          position={index + 1}
          total={items.length}
          onPrev={index > 0 ? () => step(index - 1, 'prev') : undefined}
          onNext={index < items.length - 1 ? () => step(index + 1, 'next') : undefined}
          focusRequest={focusRequest?.id === current.application_id ? focusRequest : null}
          onEscape={() => rowRefs.current.get(current.application_id)?.focus()}
          onStatusChanged={(status) =>
            setData({ ...data, items: data.items.map((r) => (r.application_id === current.application_id ? { ...r, status } : r)) })
          }
          onEvaluationChanged={onRefresh}
        />
      ) : (
        <aside className={w.card} style={{ textAlign: 'center', color: 'var(--ds-muted)' }}>
          <p style={{ margin: 0 }}>{t('apl.select')}</p>
        </aside>
      )}
      <p className={ui.visuallyHidden} role="status">
        {announce}
      </p>
    </div>
  );
}
