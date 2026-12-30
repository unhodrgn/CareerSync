import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { generatePath, Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { api } from '@/api/client';
import { useApi } from '@/api/useApi';
import { usePolling } from '@/api/usePolling';
import { Pager } from '@/components/common/Pager';
import { AiBusy } from '@/components/common/Ai';
import { AiNotice } from '@/components/common/AiNotice';
import { InitialsAvatar, ScoreRing, StatusPill, type PillTone } from '@/components/common/DesignBlocks';
import { ArrowRightIcon, ChevronRightIcon, RefreshIcon, SearchIcon, UsersIcon } from '@/components/common/icons';
import { applicantExperience } from '@/components/common/RequiredGate';
import { PageHead } from '@/components/common/Page';
import { Empty, ErrorPanel, Loading } from '@/components/common/States';
import ui from '@/components/common/ui.module.css';
import ApplicantDetail, { type DetailFocus } from '@/components/company/ApplicantDetail';
import JobHeader from '@/components/company/JobHeader';
import ResearchDemo from '@/components/company/ResearchDemo';
import { t } from '@/i18n';
import { paths } from '@/routes/paths';
import { useDocumentTitle } from '@/routes/title';
import w from '@/styles/workspace.module.css';
import { APPLICATION_STATUSES, type ApplicantList, type ApplicationStatus, type EvaluationStatus } from '@/types/application';
import { GATE_STATUSES, type GateStatusT } from '@/types/gate';

const MIN_FITS = [60, 70, 80];
const EVAL_STATUSES: EvaluationStatus[] = ['done', 'pending', 'failed'];
const PAGE = 50; // applicants per page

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

  const jobs = useApi(() => api.myJobs(), [], { cacheKey: 'myJobs' });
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
            <h1 className={w.title}>{t('m6.nav.candidates')}</h1>
            <p className={w.subtitle}>{t('m6.apl.subtitle')}</p>
          </div>
        </div>
        <Empty
          title={t('m6.apl.noRoleTitle')}
          body={t('m6.apl.noRoleBody')}
          action={
            <Link to={paths.company.jobNew} className={w.btnInk}>
              {t('m6.cJobs.createJob')}
            </Link>
          }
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
  const job = useApi(() => api.job(id), [id], { cacheKey: `job:${id}` });
  const [params, setParams] = useSearchParams();
  const [query, setQuery] = useState(() => params.get('q') ?? '');
  const [statusFilter, setStatusFilter] = useState<ApplicationStatus[]>([]);
  const [minFit, setMinFit] = useState<number | undefined>(undefined);
  const [evalFilter, setEvalFilter] = useState<EvaluationStatus | undefined>(undefined);
  // Required criteria gate (D50): filters the shown list on the server only; never removed or sorted client-side
  const [gateFilter, setGateFilter] = useState<GateStatusT | undefined>(undefined);

  useEffect(() => {
    const q = params.get('q');
    if (q !== null) setQuery(q);
  }, [params]);

  const clearQueryParam = () => {
    setQuery('');
    if (params.has('q')) {
      const next = new URLSearchParams(params);
      next.delete('q');
      setParams(next, { replace: true });
    }
  };
  // A new filter starts from the first page; a name search reads every applicant (it runs in the browser)
  const pageKey = [id, statusFilter.join(','), minFit, evalFilter, gateFilter].join('|');
  const [pageAt, setPageAt] = useState({ key: pageKey, offset: 0 });
  const searching = query.trim().length > 0;
  const offset = pageAt.key === pageKey && !searching ? pageAt.offset : 0;
  const list = useApi(
    () =>
      api.applicants(id, {
        status: statusFilter,
        min_fit: minFit,
        evaluation_status: evalFilter,
        required_gate: gateFilter,
        limit: searching ? undefined : PAGE,
        offset,
      }),
    [id, statusFilter.join(','), minFit, evalFilter, gateFilter, searching, offset],
  );
  const comparisonList = useApi(() => api.applicants(id), [id]);
  const { refresh: refreshList } = list;
  const { refresh: refreshComparison } = comparisonList;
  const refreshBoth = useCallback(() => {
    refreshList();
    refreshComparison();
  }, [refreshList, refreshComparison]);
  usePolling(list.state.status === 'ok' && list.state.data.pending_count > 0, refreshBoth);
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
  const filtered =
    query.trim().length > 0 || statusFilter.length > 0 || minFit !== undefined || evalFilter !== undefined || gateFilter !== undefined;

  return (
    <div className={w.page}>
      {!standalone && <JobHeader job={job.state.data} />}
      {import.meta.env.DEV && import.meta.env.VITE_CAREERSYNC_RESEARCH_UI === '1' && <ResearchDemo jobId={id} />}

      {/* Unified Job Switcher + Stage Pills + M6 Filter Card */}
      <div className={w.filterCard}>
        <div className={`${w.rowBetween} ${w.filterCardHead}`}>
          {standalone && activeJobs.length > 0 && (
            <select
              className={w.jobSelect}
              aria-label={t('m6.apl.selectJob')}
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

          {/* Stage status pills */}
          <div className={`${w.chipRow} ${w.filterCardChips}`} role="group" aria-label={t('apl.filter.status')}>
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
            {query.trim() && (
              <button
                type="button"
                className={w.filterPill}
                data-active="true"
                onClick={clearQueryParam}
                aria-label={t('m6.apl.clearSearch')}
              >
                {t('m6.apl.activeSearchChip', { q: query.trim() })} ×
              </button>
            )}
          </div>
        </div>

        <div className={w.applicantsFilterGrid} data-filtered={filtered ? 'true' : undefined}>
          <div className={w.filterField}>
            <span className={w.filterLabel}>{t('m6.apl.searchLabel')}</span>
            <div className={w.searchRel}>
              <SearchIcon width={14} height={14} className={w.searchIconInline} />
              <input
                type="search"
                className={w.searchInputPadded}
                value={query}
                placeholder={t('m6.apl.searchPlaceholder')}
                aria-label={t('m6.apl.searchLabel')}
                onChange={(e) => setQuery(e.target.value)}
              />
            </div>
          </div>

          <label className={w.filterField}>
            <span className={w.filterLabel}>{t('apl.filter.minFit')}</span>
            <select
              className={w.filterSelect}
              value={minFit ?? ''}
              onChange={(e) => setMinFit(e.target.value ? Number(e.target.value) : undefined)}
            >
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
            <select
              className={w.filterSelect}
              value={evalFilter ?? ''}
              onChange={(e) => setEvalFilter((e.target.value || undefined) as EvaluationStatus | undefined)}
            >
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
              <select
                className={w.filterSelect}
                value={gateFilter ?? ''}
                onChange={(e) => setGateFilter((e.target.value || undefined) as GateStatusT | undefined)}
              >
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
              className={`${w.btnOutline} ${w.btnSm}`}
              onClick={() => {
                setStatusFilter([]);
                setMinFit(undefined);
                setEvalFilter(undefined);
                setGateFilter(undefined);
                clearQueryParam();
              }}
            >
              {t('apl.filter.reset')}
            </button>
          )}
        </div>
      </div>

      {list.state.status === 'loading' && <Loading rows={6} />}
      {list.state.status === 'error' && <ErrorPanel error={list.state.error} onRetry={list.reload} />}
      {list.state.status === 'ok' && (
        <Board
          data={list.state.data}
          criteriaCount={job.state.data.criteria_count}
          canCompare={
            comparisonList.state.status === 'ok' &&
            comparisonList.state.data.job_id === id &&
            Boolean(topRankedPair(comparisonList.state.data))
          }
          compareStatus={comparisonList.state.status}
          query={query}
          selected={selected}
          onSelect={select}
          onRefresh={() => {
            list.reload();
            comparisonList.reload();
          }}
          setData={list.setData}
          filtered={filtered}
        />
      )}
      {list.state.status === 'ok' && !searching && (
        <Pager
          total={list.state.data.filtered_count}
          limit={PAGE}
          offset={offset}
          onChange={(next) => setPageAt({ key: pageKey, offset: next })}
        />
      )}
    </div>
  );
}

function Board({
  data,
  criteriaCount,
  canCompare,
  compareStatus,
  query,
  selected,
  onSelect,
  onRefresh,
  setData,
  filtered,
}: {
  data: ApplicantList;
  criteriaCount: number;
  canCompare: boolean;
  compareStatus: 'loading' | 'error' | 'ok';
  query: string;
  selected: number | null;
  onSelect: (id: number) => void;
  onRefresh: () => void;
  setData: (d: ApplicantList) => void;
  filtered: boolean;
}) {
  const q = query.trim().toLowerCase();
  const items = q ? data.items.filter((r) => r.name.toLowerCase().includes(q) || r.email.toLowerCase().includes(q)) : data.items;

  const index = items.findIndex((r) => r.application_id === selected);
  const current = index >= 0 ? items[index] : null;
  useDocumentTitle(current?.name, 'page.company.applicantDetail.title');
  const rowRefs = useRef(new Map<number, HTMLTableRowElement>());
  const detailAnchorRef = useRef<HTMLDivElement>(null);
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
    if (window.innerWidth <= 1440) {
      detailAnchorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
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

  const pendingCount = data.pending_count;

  return (
    <div className={w.applicantsSplit}>
      <section className={w.tableCard} aria-label={t('page.company.applicants.title')}>
        <div className={w.rowBetween}>
          <div>
            <div className={w.flexRowSm}>
              <strong style={{ fontSize: 15 }}>
                {filtered
                  ? t('apl.total', { shown: q ? items.length : data.filtered_count, total: data.total_count })
                  : t('m6.apl.totalCount', { n: data.total_count })}
              </strong>
              <span className={w.pillMetaGray}>{t('m6.apl.criteriaCount', { n: criteriaCount })}</span>
            </div>
          </div>
          <div className={w.flexRowSm} style={{ minHeight: 34 }}>
            {pendingCount > 0 && (
              <>
                <AiBusy as="span">{t('m6.apl.inProgress', { n: pendingCount })}</AiBusy>
                <button type="button" className={`${w.btnOutline} ${w.btnSm}`} onClick={onRefresh}>
                  <RefreshIcon width={14} height={14} /> {t('common.refresh')}
                </button>
              </>
            )}
            {canCompare ? (
              <Link
                className={`${w.btnEmerald} ${w.btnSm}`}
                to={generatePath(paths.company.applicantComparison, { jobId: String(data.job_id) })}
              >
                <UsersIcon width={14} height={14} />
                {t('compare.title')}
                <ArrowRightIcon width={14} height={14} />
              </Link>
            ) : (
              <span style={{ fontSize: 12.5, color: 'var(--ds-muted)' }}>
                {t(
                  compareStatus === 'loading'
                    ? 'compare.checking'
                    : compareStatus === 'error'
                      ? 'compare.unavailable'
                      : 'compare.notEnough',
                )}
              </span>
            )}
          </div>
        </div>

        {items.length === 0 ? (
          <Empty title={t('apl.noMatch')} />
        ) : (
          <div className={w.tableWrap}>
            <table className={`${w.dataTable} ${w.responsiveTable}`}>
              <thead>
                <tr>
                  <th>{t('apl.col.rank')}</th>
                  <th>{t('apl.col.name')}</th>
                  <th>{t('m6.apl.colExperience')}</th>
                  <th>{t('apl.col.status')}</th>
                  <th>{t('apl.col.fit')}</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {items.map((a, i) => {
                  const active = current?.application_id === a.application_id;
                  const rowLabel = a.rank !== null ? t('apl.row.ranked', { rank: a.rank, name: a.name }) : a.name;
                  return (
                    <tr
                      key={a.application_id}
                      ref={(el) => {
                        if (el) rowRefs.current.set(a.application_id, el);
                        else rowRefs.current.delete(a.application_id);
                      }}
                      tabIndex={0}
                      data-selected={active ? 'true' : undefined}
                      aria-label={active ? t('apl.row.selected', { label: rowLabel }) : rowLabel}
                      style={{ cursor: 'pointer' }}
                      onClick={() => openRow(a.application_id)}
                      onKeyDown={(e) => onRowKey(e, i, a.application_id)}
                    >
                      <td data-label={t('apl.col.rank')} style={{ fontWeight: 700, color: 'var(--ds-muted)', whiteSpace: 'nowrap' }}>
                        #{a.rank ?? '—'}
                      </td>
                      <td data-label={t('apl.col.name')}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                          <InitialsAvatar name={a.name} size={34} />
                          <div style={{ minWidth: 0 }}>
                            <div style={{ fontWeight: 600, overflowWrap: 'break-word' }}>{a.name}</div>
                            <div style={{ fontSize: 12, color: 'var(--ds-muted)', overflowWrap: 'break-word' }}>{a.email}</div>
                          </div>
                        </div>
                      </td>
                      <td data-label={t('m6.apl.colExperience')}>
                        {a.evaluation_status === 'done' ? applicantExperience(a.experience_months, a.required_gate) : '—'}
                      </td>
                      <td data-label={t('apl.col.status')} style={{ whiteSpace: 'nowrap' }}>
                        <StatusPill tone={APP_TONE[a.status]}>{t(`appStatus.${a.status}`)}</StatusPill>
                      </td>
                      <td data-label={t('apl.col.fit')} style={{ whiteSpace: 'nowrap' }}>
                        {a.fit !== null ? (
                          <ScoreRing score={a.fit} size={38} stroke={3.5} unit="" colorMode="emerald" />
                        ) : a.evaluation_status === 'pending' ? (
                          <AiBusy as="span">{t('evalStatus.pending')}</AiBusy>
                        ) : (
                          <span className={ui.caption}>{t(`evalStatus.${a.evaluation_status}`)}</span>
                        )}
                      </td>
                      <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                        <button
                          type="button"
                          className={`${active ? w.btnEmerald : w.btnOutline} ${w.btnIcon}`}
                          aria-label={t('apl.openFor', { name: a.name })}
                          title={t('apl.open')}
                          onClick={(event) => {
                            event.stopPropagation();
                            openRow(a.application_id);
                          }}
                        >
                          <ChevronRightIcon width={16} height={16} />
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
          <p className={ui.caption}>{t('apl.detail.excluded', { names: data.excluded_criteria.map((c) => c.name).join(', ') })}</p>
        )}
      </section>

      {/* While the first applicant is being opened, a screen tall: the note below is not pushed down */}
      <div ref={detailAnchorRef} style={{ minWidth: 0, minHeight: !current && items.length > 0 ? '100vh' : undefined }}>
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
      </div>
      <footer className={w.dashFootnote} style={{ gridColumn: '1 / -1' }}>
        <AiNotice notice={data.notice} />
      </footer>
      <p className={ui.visuallyHidden} role="status">
        {announce}
      </p>
    </div>
  );
}
