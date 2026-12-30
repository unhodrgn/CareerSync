import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { generatePath, Link, useLocation, useSearchParams } from 'react-router';
import { api } from '@/api/client';
import { useApi, useSettled } from '@/api/useApi';
import { usePolling } from '@/api/usePolling';
import { aiConsentWithdrawn, useAuth } from '@/auth/AuthContext';
import { AiBusy } from '@/components/common/Ai';
import { AiInsightsPanel, CompanyMonogram, designStyles, ScoreRing, SegmentedTabPill } from '@/components/common/DesignBlocks';
import { closingLabel, deadlineLabel, experienceLabel, formatDate } from '@/components/common/format';
import {
  AlertIcon,
  BookmarkFilledIcon,
  BookmarkIcon,
  CheckIcon,
  ClockIcon,
  InfoIcon,
  MapPinIcon,
  RefreshIcon,
  UploadIcon,
} from '@/components/common/icons';
import { bandLabel, employmentLabel } from '@/components/common/Labels';
import { gateLabel, hasGate } from '@/components/common/RequiredGate';
import { useSavedJobs } from '@/components/common/savedJobs';
import { Empty, Loading } from '@/components/common/States';
import { onTabListKey } from '@/components/common/tabKeys';
import { CategoryCells, PreferenceUnsetNote, preferenceStatus, ScoreNote } from '@/components/seeker/Match';
import SeekerGate from '@/components/seeker/SeekerGate';
import { t } from '@/i18n';
import { cameFrom } from '@/routes/cameFrom';
import { paths } from '@/routes/paths';
import type { ApplicationOut } from '@/types/application';
import type { JobListItem } from '@/types/job';
import type { CategoryScore, RecommendedJob } from '@/types/recommendation';
import w from '@/styles/workspace.module.css';

type Tab = 'recommended' | 'saved' | 'applied';

function parseTab(raw: string | null): Tab {
  return raw === 'saved' || raw === 'applied' ? raw : 'recommended';
}

function SaveButton({ saved, onClick }: { saved: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      className={`${w.btnOutline} ${w.btnIcon}`}
      onClick={onClick}
      aria-label={saved ? t('m6.jobs.removeBookmark') : t('m6.jobs.saveBookmark')}
    >
      {saved ? <BookmarkFilledIcon width={14} height={14} /> : <BookmarkIcon width={14} height={14} />}
    </button>
  );
}

function JobFacts({
  job,
}: {
  job: Pick<JobListItem, 'location' | 'employment_type'> & Partial<Pick<JobListItem, 'min_experience_years'>>;
}) {
  return (
    <div className={w.recoFacts}>
      <span>
        <MapPinIcon width={14} height={14} /> {job.location}
      </span>
      <span>
        <ClockIcon width={14} height={14} /> {employmentLabel(job.employment_type)}
      </span>
      {job.min_experience_years !== undefined && <span>{experienceLabel(job.min_experience_years)}</span>}
    </div>
  );
}

/** The one card of all three tabs: the job on the left, its score or status in the dark panel. */
function JobRow({
  to,
  title,
  company,
  tags,
  facts,
  categories,
  date,
  actions,
  ring = false,
  panel,
}: {
  to: string;
  title: string;
  company: string;
  tags: ReactNode;
  facts?: ReactNode;
  categories?: CategoryScore[];
  date: string;
  actions: ReactNode;
  /** The panel starts with a score ring: on narrow screens its words stand beside it. */
  ring?: boolean;
  panel: ReactNode;
}) {
  const here = useLocation();
  return (
    <article className={w.twoPartCard}>
      <div className={w.cardLeft}>
        <div className={w.recoHead}>
          <CompanyMonogram name={company} size={42} />
          <div className={w.minW0}>
            <Link to={to} state={cameFrom(here)} className={w.activityLink} style={{ fontSize: 17, fontWeight: 700 }}>
              {title}
            </Link>
            <div className={w.mutedCaption}>{company}</div>
          </div>
          <div className={w.recoTags}>{tags}</div>
          {facts}
        </div>
        {categories && <CategoryCells categories={categories.slice(0, 3)} />}
        <div className={w.rowBetween}>
          <span style={{ fontSize: 12, color: 'var(--ds-muted)' }}>{date}</span>
          <div className={w.flexRow} style={{ gap: 8 }}>
            {actions}
          </div>
        </div>
      </div>
      <div className={w.forestPanel} data-compact={ring ? 'ring' : ''}>
        {panel}
      </div>
    </article>
  );
}

/** Seeker AI Jobs view with real recommendation + job + applied APIs. */
export default function RecommendedJobs() {
  const { user } = useAuth();
  const here = useLocation();
  const [params, setParams] = useSearchParams();
  const [tab, setTab] = useState<Tab>(() => parseTab(params.get('tab')));
  const [filterText, setFilterText] = useState(() => params.get('q') ?? '');
  const [modeFilter, setModeFilter] = useState<string>(() => params.get('employment') ?? '');
  const [sortBy, setSortBy] = useState<'match' | 'deadline'>('match');

  // Keep state synced when sidebar links (/seeker/jobs?tab=saved) or topbar search (?q=...) update URL params
  useEffect(() => {
    setTab(parseTab(params.get('tab')));
    const q = params.get('q');
    if (q !== null) setFilterText(q);
    else if (!params.toString()) setFilterText('');
    const emp = params.get('employment');
    if (emp !== null) setModeFilter(emp);
  }, [params]);

  const { savedIds, isSaved, toggleSave } = useSavedJobs();
  const { state: recoState, reload, refresh } = useApi(() => api.recommendations(50), [], { cacheKey: 'recommendations:50' });
  usePolling(recoState.status === 'ok' && recoState.data.pending_count > 0, refresh);
  const { state: prefsState } = useApi(() => api.myPreferences(), [], { cacheKey: 'myPreferences' });
  const { state: jobsState } = useApi(() => api.jobs({ limit: 100 }), [], { cacheKey: 'jobs:limit100' });
  const { state: appsState } = useApi(() => api.myApplications(), [], { cacheKey: 'myApplications' });

  const prefs = prefsState.status === 'ok' ? prefsState.data : null;
  const prefsStatus = preferenceStatus(prefsState);
  const allJobs = useMemo<JobListItem[]>(() => (jobsState.status === 'ok' ? jobsState.data.items : []), [jobsState]);
  const apps = useMemo<ApplicationOut[]>(() => (appsState.status === 'ok' ? appsState.data : []), [appsState]);
  const appliedByJobId = useMemo(() => new Map(apps.map((a) => [a.job_id, a])), [apps]);
  const jobById = useMemo(() => new Map(allJobs.map((j) => [j.id, j])), [allJobs]);

  const recos = useMemo<RecommendedJob[]>(() => (recoState.status === 'ok' ? recoState.data.items : []), [recoState]);
  const recoById = useMemo(() => new Map(recos.map((r) => [r.job_id, r])), [recos]);

  // The overview stands below the list on narrow screens, so it waits for the first answer instead of moving
  const recoSettled = useSettled(recoState);

  const changeTab = (next: Tab) => {
    setTab(next);
    const p = new URLSearchParams(params);
    if (next === 'recommended') p.delete('tab');
    else p.set('tab', next);
    setParams(p, { replace: true });
  };

  const filteredRecos = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    const list = recos.filter((r) => {
      if (modeFilter && r.employment_type !== modeFilter) return false;
      if (q && !r.title.toLowerCase().includes(q) && !r.company_name.toLowerCase().includes(q)) return false;
      return true;
    });
    if (sortBy === 'deadline') {
      return [...list].sort((a, b) => (a.deadline ?? '9999').localeCompare(b.deadline ?? '9999'));
    }
    return list;
  }, [recos, filterText, modeFilter, sortBy]);

  // The public list leaves out expired jobs, so saved ones are read one by one; a job the company closed is a 404 and stays out
  const [pastJobs, setPastJobs] = useState<JobListItem[]>([]);
  const askedPast = useRef(new Set<number>());
  useEffect(() => {
    if (jobsState.status !== 'ok') return;
    const missing = savedIds.filter((id) => !jobById.has(id) && !askedPast.current.has(id));
    if (missing.length === 0) return;
    missing.forEach((id) => askedPast.current.add(id));
    void Promise.all(missing.map((id) => api.job(id).catch(() => null))).then((found) =>
      setPastJobs((prev) => [...prev, ...found.filter((j) => j !== null)]),
    );
  }, [jobsState.status, savedIds, jobById]);
  const savedJobs = useMemo(
    () => savedIds.map((id) => jobById.get(id) ?? pastJobs.find((j) => j.id === id)).filter((j): j is JobListItem => !!j),
    [savedIds, jobById, pastJobs],
  );

  const savedJobsList = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    const list = savedJobs.filter(
      (j) =>
        (!modeFilter || j.employment_type === modeFilter) &&
        (!q || j.title.toLowerCase().includes(q) || j.company_name.toLowerCase().includes(q)),
    );
    // Expired jobs always stand last
    return list.sort(
      (a, b) =>
        Number(a.expired) - Number(b.expired) ||
        (sortBy === 'deadline'
          ? (a.deadline ?? '9999').localeCompare(b.deadline ?? '9999')
          : (recoById.get(b.id)?.match_score ?? -1) - (recoById.get(a.id)?.match_score ?? -1)),
    );
  }, [savedJobs, recoById, filterText, modeFilter, sortBy]);

  const filteredApplied = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    return apps.filter((a) => !q || a.job_title.toLowerCase().includes(q) || a.company_name.toLowerCase().includes(q));
  }, [apps, filterText]);

  // The tabs count everything; with a filter on, this says how much of the open tab is shown
  const filtering = filterText.trim() !== '' || (tab !== 'applied' && modeFilter !== '');
  const [shown, total] =
    tab === 'recommended'
      ? [filteredRecos.length, recos.length]
      : tab === 'saved'
        ? [savedJobsList.length, savedJobs.length]
        : [filteredApplied.length, apps.length];

  const strongCount = recos.filter((r) => r.match_score >= 80).length;
  const goodCount = recos.filter((r) => r.match_score >= 60 && r.match_score < 80).length;
  const topScore = recos.length > 0 ? Math.floor(recos[0].match_score) : null;

  return (
    <div className={w.page}>
      <div className={w.rowBetween}>
        <p className={w.subtitle} style={{ margin: 0 }}>
          {t('m6.jobs.subtitle', { recos: recos.length, apps: apps.length, saved: savedJobs.length })}
        </p>
        <div className={w.headActions}>
          <button type="button" className={w.btnOutline} onClick={reload}>
            <RefreshIcon width={14} height={14} />
            {t('common.refresh')}
          </button>
          <Link to={paths.seeker.cv} className={w.btnEmerald}>
            <UploadIcon width={15} height={15} />
            {t('m6.dash.cvUpload')}
          </Link>
        </div>
      </div>

      <div className={w.twoCol}>
        <section className={w.listSurface} aria-label={t('m6.jobs.listAria')}>
          <div className={w.rowBetween}>
            <div className={designStyles.segmented} role="tablist" onKeyDown={onTabListKey} aria-label={t('m6.jobs.listAria')}>
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'recommended'}
                tabIndex={tab === 'recommended' ? 0 : -1}
                className={designStyles.segBtn}
                data-active={tab === 'recommended'}
                onClick={() => changeTab('recommended')}
              >
                {tab === 'recommended' && <SegmentedTabPill layoutId="seeker-jobs-tabs" />}
                <span className={designStyles.segLabel}>
                  {t('m6.jobs.tabRecommended')} <span className={designStyles.segCount}>{recos.length}</span>
                </span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'saved'}
                tabIndex={tab === 'saved' ? 0 : -1}
                className={designStyles.segBtn}
                data-active={tab === 'saved'}
                onClick={() => changeTab('saved')}
              >
                {tab === 'saved' && <SegmentedTabPill layoutId="seeker-jobs-tabs" />}
                <span className={designStyles.segLabel}>
                  {t('m6.jobs.tabSaved')} <span className={designStyles.segCount}>{savedJobs.length}</span>
                </span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'applied'}
                tabIndex={tab === 'applied' ? 0 : -1}
                className={designStyles.segBtn}
                data-active={tab === 'applied'}
                onClick={() => changeTab('applied')}
              >
                {tab === 'applied' && <SegmentedTabPill layoutId="seeker-jobs-tabs" />}
                <span className={designStyles.segLabel}>
                  {t('m6.jobs.tabApplied')} <span className={designStyles.segCount}>{apps.length}</span>
                </span>
              </button>
            </div>

            <div className={w.headActions}>
              <input
                type="search"
                className={w.filterInput}
                style={{ width: 220, height: 36, borderRadius: 999, backgroundColor: 'var(--ds-surface)' }}
                placeholder={t('m6.jobs.filterPlaceholder')}
                aria-label={t('m6.jobs.filterPlaceholder')}
                value={filterText}
                onChange={(e) => setFilterText(e.target.value)}
              />
              {tab !== 'applied' && (
                <select
                  className={w.filterSelect}
                  style={{ width: 'auto', minHeight: 36, borderRadius: 999, backgroundColor: 'var(--ds-surface)' }}
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as 'match' | 'deadline')}
                  aria-label={t('m6.jobs.sortAria')}
                >
                  <option value="match">{t('m6.jobs.sortMatch')}</option>
                  <option value="deadline">{t('m6.jobs.sortDeadline')}</option>
                </select>
              )}
            </div>
          </div>

          {(tab !== 'applied' || filtering) && (
            <div className={w.chipRow}>
              {(tab === 'applied'
                ? []
                : [
                    ['', t('m6.dash.all')],
                    ['full_time', t('employment.full_time')],
                    ['contract', t('employment.contract')],
                    ['intern', t('employment.intern')],
                  ]
              ).map(([val, label]) => (
                <button
                  key={val || 'all'}
                  type="button"
                  className={w.filterPill}
                  data-active={modeFilter === val}
                  onClick={() => setModeFilter(val)}
                >
                  {label}
                </button>
              ))}
              {filtering && (
                <span className={w.mutedCaption} role="status">
                  {t('m6.jobs.shown', { shown, total })}
                </span>
              )}
            </div>
          )}

          {tab === 'recommended' && (
            <>
              {recoState.status === 'loading' && <Loading rows={4} />}
              {recoState.status === 'error' && (
                <SeekerGate
                  error={recoState.error}
                  onRetry={reload}
                  noCv={{ title: t('reco.noCv.title'), body: t('reco.noCv.body'), action: t('reco.noCv.action') }}
                />
              )}
              {recoState.status === 'ok' && (
                <>
                  {recoState.data.pending_count > 0 && (
                    <div className={w.rowBetween}>
                      <AiBusy as="span">{t('reco.pending', { n: recoState.data.pending_count })}</AiBusy>
                    </div>
                  )}
                  {filteredRecos.length === 0 ? (
                    <Empty
                      icon="blocked"
                      title={t('m6.jobs.noMatchTitle')}
                      body={t('reco.empty.body')}
                      action={
                        <Link to={paths.seeker.preferences} className={w.btnInk}>
                          {t('reco.empty.action')}
                        </Link>
                      }
                    />
                  ) : (
                    filteredRecos.map((job) => {
                      const facts = jobById.get(job.job_id);
                      const detailUrl = generatePath(paths.jobDetail, { jobId: String(job.job_id) });
                      const saved = isSaved(job.job_id);
                      return (
                        <JobRow
                          key={job.job_id}
                          to={detailUrl}
                          title={job.title}
                          company={job.company_name}
                          tags={
                            <>
                              <span className={w.pillMetaTag}>{deadlineLabel({ deadline: job.deadline, expired: false })}</span>
                              <span className={w.pillMetaGray}>{t('m6.dash.notApplied')}</span>
                            </>
                          }
                          facts={<JobFacts job={{ ...job, min_experience_years: facts?.min_experience_years }} />}
                          categories={job.categories}
                          date={closingLabel(job)}
                          actions={
                            <>
                              <SaveButton saved={saved} onClick={() => toggleSave(job.job_id)} />
                              <Link to={detailUrl} state={cameFrom(here)} className={`${w.btnEmerald} ${w.btnSm}`}>
                                {t('m6.jobs.viewAndApply')}
                              </Link>
                            </>
                          }
                          ring
                          panel={
                            <>
                              <ScoreRing score={job.match_score} size={74} stroke={4.5} unit="pts" surface="dark" colorMode="emerald" />
                              <strong style={{ fontSize: 13.5 }}>{bandLabel(job.match_level)}</strong>
                              <ul className={w.forestChecklist}>
                                <li>
                                  {prefsStatus === 'set' ? <CheckIcon width={12} height={12} /> : <InfoIcon width={12} height={12} />}
                                  {prefsStatus === 'set'
                                    ? t('m6.jobs.prefPts', { n: Math.floor(job.preference_score) })
                                    : t('m6.jobs.prefUnset')}
                                </li>
                                {hasGate(job.required_gate) && (
                                  <li>
                                    {job.required_gate.status === 'PASS' ? (
                                      <CheckIcon width={12} height={12} />
                                    ) : (
                                      <AlertIcon width={12} height={12} />
                                    )}
                                    {gateLabel(job.required_gate.status)}
                                  </li>
                                )}
                              </ul>
                            </>
                          }
                        />
                      );
                    })
                  )}
                </>
              )}
            </>
          )}

          {tab === 'saved' && (
            <>
              {savedJobsList.length === 0 ? (
                <Empty title={t('m6.jobs.noSavedTitle')} body={t('m6.jobs.noSavedBody')} />
              ) : (
                savedJobsList.map((job) => {
                  const applied = appliedByJobId.get(job.id);
                  const reco = !applied && !job.expired ? recoById.get(job.id) : undefined;
                  const detailUrl = generatePath(paths.jobDetail, { jobId: String(job.id) });
                  return (
                    <JobRow
                      key={job.id}
                      to={detailUrl}
                      title={job.title}
                      company={job.company_name}
                      tags={
                        <>
                          <span className={job.expired ? w.pillMetaGray : w.pillMetaTag}>
                            {job.expired ? t('m6.jobs.expired') : deadlineLabel(job)}
                          </span>
                          <span className={applied ? w.pillMetaBlue : w.pillMetaGray}>
                            {t(applied ? 'm6.dash.applied' : 'm6.dash.notApplied')}
                          </span>
                        </>
                      }
                      facts={<JobFacts job={job} />}
                      categories={reco?.categories}
                      date={closingLabel(job)}
                      actions={
                        <>
                          <SaveButton saved onClick={() => toggleSave(job.id)} />
                          <Link
                            to={applied ? paths.seeker.applications : detailUrl}
                            state={cameFrom(here)}
                            className={`${job.expired ? w.btnOutline : w.btnEmerald} ${w.btnSm}`}
                          >
                            {applied ? t('m6.jobs.trackApp') : job.expired ? t('m6.dash.details') : t('m6.jobs.viewAndApply')}
                          </Link>
                        </>
                      }
                      ring={!!reco}
                      panel={
                        applied ? (
                          <strong style={{ fontSize: 13.5 }}>{t(`appStatus.${applied.status}`)}</strong>
                        ) : reco ? (
                          <>
                            <ScoreRing score={reco.match_score} size={74} stroke={4.5} unit="pts" surface="dark" colorMode="emerald" />
                            <strong style={{ fontSize: 13.5 }}>{bandLabel(reco.match_level)}</strong>
                          </>
                        ) : (
                          <span style={{ fontSize: 12.5 }}>{t(job.expired ? 'm6.jobs.expired' : 'm6.jobs.openRole')}</span>
                        )
                      }
                    />
                  );
                })
              )}
            </>
          )}

          {tab === 'applied' && (
            <>
              {filteredApplied.length === 0 ? (
                <Empty title={t('m6.jobs.noAppsTitle')} body={t('m6.jobs.noAppsBody')} />
              ) : (
                filteredApplied.map((a) => (
                  <JobRow
                    key={a.id}
                    to={generatePath(paths.jobDetail, { jobId: String(a.job_id) })}
                    title={a.job_title}
                    company={a.company_name}
                    tags={<span className={w.pillMetaBlue}>{t('m6.dash.applied')}</span>}
                    date={t('job.appliedOn', { date: formatDate(a.created_at) })}
                    actions={
                      <>
                        <Link to={generatePath(paths.seeker.jobPrep, { jobId: String(a.job_id) })} className={`${w.btnOutline} ${w.btnSm}`}>
                          {t('m6.jobs.prepare')}
                        </Link>
                        <Link to={paths.seeker.applications} className={`${w.btnInk} ${w.btnSm}`}>
                          {t('m6.jobs.trackApp')}
                        </Link>
                      </>
                    }
                    panel={
                      <>
                        <strong style={{ fontSize: 13.5 }}>{t(`appStatus.${a.status}`)}</strong>
                        <span style={{ fontSize: 12, color: 'var(--ds-on-match-muted)' }}>{t('m6.jobs.recruiterStatusNote')}</span>
                      </>
                    }
                  />
                ))
              )}
            </>
          )}
        </section>

        {recoSettled && (
          <AiInsightsPanel
            title={t('m6.jobs.overviewTitle')}
            subtitle={t('m6.jobs.overviewSub')}
            headerAction={
              <Link to={paths.seeker.preferences} className={`${w.btnOutline} ${w.btnSm}`}>
                {t('nav.seeker.preferences')}
              </Link>
            }
          >
            {user && aiConsentWithdrawn(user) ? (
              <p className={designStyles.insightsNote}>{t('match.noConsent')}</p>
            ) : (
              <>
                <div className={designStyles.insightsMetrics}>
                  <div className={designStyles.insightsMetric}>
                    <span className={designStyles.insightsMetricLabel}>{t('m6.jobs.strongMatch')}</span>
                    <strong className={designStyles.insightsMetricValEmerald}>{strongCount}</strong>
                  </div>
                  <div className={designStyles.insightsMetric}>
                    <span className={designStyles.insightsMetricLabel}>{t('m6.jobs.goodMatch')}</span>
                    <strong className={designStyles.insightsMetricVal}>{goodCount}</strong>
                  </div>
                  <div className={designStyles.insightsMetric}>
                    <span className={designStyles.insightsMetricLabel}>{t('m6.jobs.savedRoles')}</span>
                    <strong className={designStyles.insightsMetricVal}>{savedJobs.length}</strong>
                  </div>
                  <div className={designStyles.insightsMetric}>
                    <span className={designStyles.insightsMetricLabel}>{t('m6.jobs.topMatch')}</span>
                    <strong className={designStyles.insightsMetricVal}>
                      {topScore !== null ? `${topScore}${t('match.points')}` : '—'}
                    </strong>
                  </div>
                </div>

                {(prefsStatus === 'unset' || prefs) && (
                  <div className={designStyles.insightsSection}>
                    {prefsStatus === 'unset' && <PreferenceUnsetNote />}
                    {prefs && (
                      <p className={designStyles.insightsNote}>
                        {t('m6.jobs.talentPoolLabel')} <strong>{prefs.profile_public ? t('m6.jobs.on') : t('m6.jobs.off')}</strong>.{' '}
                        {!prefs.profile_public && <Link to={paths.seeker.preferences}>{t('m6.jobs.enableSettings')}</Link>}
                      </p>
                    )}
                  </div>
                )}

                <div className={designStyles.insightsActions}>
                  {recos.length === 0 ? (
                    <Link to={paths.seeker.cv} className={w.btnEmerald}>
                      {t('m6.jobs.uploadConfirmCv')}
                    </Link>
                  ) : (
                    <Link to={paths.seeker.preferences} className={w.btnInk}>
                      {t('m6.jobs.adjustPrefs')}
                    </Link>
                  )}
                  <Link to={paths.jobs} className={w.btnOutline}>
                    {t('m6.jobs.browseAll')}
                  </Link>
                </div>
              </>
            )}
          </AiInsightsPanel>
        )}
      </div>

      {tab === 'recommended' && recoState.status === 'ok' && (
        <footer style={{ marginTop: 4 }}>
          <ScoreNote notice={recoState.data.notice} />
        </footer>
      )}
    </div>
  );
}
