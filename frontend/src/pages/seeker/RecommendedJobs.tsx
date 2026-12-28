import { useEffect, useMemo, useState } from 'react';
import { generatePath, Link, useSearchParams } from 'react-router';
import { api } from '@/api/client';
import { useApi, useSettled } from '@/api/useApi';
import { usePolling } from '@/api/usePolling';
import { aiConsentWithdrawn, useAuth } from '@/auth/AuthContext';
import { AiBusy } from '@/components/common/Ai';
import { AiInsightsPanel, CompanyMonogram, designStyles, ScoreRing, SegmentedTabPill } from '@/components/common/DesignBlocks';
import { deadlineLabel, experienceLabel, formatDate } from '@/components/common/format';
import { BookmarkFilledIcon, BookmarkIcon, CheckIcon, ClockIcon, MapPinIcon, RefreshIcon, UploadIcon } from '@/components/common/icons';
import { bandLabel, employmentLabel } from '@/components/common/Labels';
import { useSavedJobs } from '@/components/common/savedJobs';
import { Empty, Loading } from '@/components/common/States';
import { onTabListKey } from '@/components/common/tabKeys';
import { PreferenceUnsetNote, preferenceStatus, ScoreNote } from '@/components/seeker/Match';
import SeekerGate from '@/components/seeker/SeekerGate';
import { t } from '@/i18n';
import { paths } from '@/routes/paths';
import type { ApplicationOut } from '@/types/application';
import type { JobListItem } from '@/types/job';
import type { RecommendedJob } from '@/types/recommendation';
import w from '@/styles/workspace.module.css';

type Tab = 'recommended' | 'saved' | 'applied';

function parseTab(raw: string | null): Tab {
  return raw === 'saved' || raw === 'applied' ? raw : 'recommended';
}

/** Seeker AI Jobs view with real recommendation + job + applied APIs. */
export default function RecommendedJobs() {
  const { user } = useAuth();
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

  const savedJobsList = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    const list = savedIds
      .map((id) => jobById.get(id))
      .filter((j): j is JobListItem => !!j)
      .filter(
        (j) =>
          (!modeFilter || j.employment_type === modeFilter) &&
          (!q || j.title.toLowerCase().includes(q) || j.company_name.toLowerCase().includes(q)),
      );
    if (sortBy === 'deadline') {
      return [...list].sort((a, b) => (a.deadline ?? '9999').localeCompare(b.deadline ?? '9999'));
    }
    return [...list].sort((a, b) => (recoById.get(b.id)?.match_score ?? -1) - (recoById.get(a.id)?.match_score ?? -1));
  }, [savedIds, jobById, recoById, filterText, modeFilter, sortBy]);

  const filteredApplied = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    return apps.filter((a) => !q || a.job_title.toLowerCase().includes(q) || a.company_name.toLowerCase().includes(q));
  }, [apps, filterText]);

  const strongCount = recos.filter((r) => r.match_score >= 80).length;
  const goodCount = recos.filter((r) => r.match_score >= 60 && r.match_score < 80).length;
  const topScore = recos.length > 0 ? Math.floor(recos[0].match_score) : null;

  return (
    <div className={w.page}>
      <div className={w.rowBetween}>
        <p className={w.subtitle} style={{ margin: 0 }}>
          {t('m6.jobs.subtitle', { recos: recos.length, apps: apps.length, saved: savedIds.length })}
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
                  {t('m6.jobs.tabSaved')} <span className={designStyles.segCount}>{savedJobsList.length}</span>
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
                style={{ width: 220, height: 36, borderRadius: 999, background: 'var(--ds-surface)' }}
                placeholder={t('m6.jobs.filterPlaceholder')}
                aria-label={t('m6.jobs.filterPlaceholder')}
                value={filterText}
                onChange={(e) => setFilterText(e.target.value)}
              />
              {tab !== 'applied' && (
                <select
                  className={w.filterSelect}
                  style={{ width: 'auto', minHeight: 36, borderRadius: 999, background: 'var(--ds-surface)' }}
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

          {tab !== 'applied' && (
            <div className={w.chipRow}>
              {[
                ['', t('m6.dash.all')],
                ['full_time', t('employment.full_time')],
                ['contract', t('employment.contract')],
                ['intern', t('employment.intern')],
              ].map(([val, label]) => (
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
                        <article key={job.job_id} className={w.twoPartCard}>
                          <div className={w.cardLeft}>
                            <div className={w.rowBetween} style={{ alignItems: 'flex-start' }}>
                              <div className={w.flexRow} style={{ alignItems: 'flex-start', gap: 12 }}>
                                <CompanyMonogram name={job.company_name} size={42} />
                                <div className={w.minW0}>
                                  <div className={w.chipRow} style={{ gap: 6, marginBottom: 4 }}>
                                    <span className={w.pillMetaTag}>{deadlineLabel({ deadline: job.deadline, expired: false })}</span>
                                    <span className={w.pillMetaGray}>{t('m6.dash.notApplied')}</span>
                                  </div>
                                  <Link to={detailUrl} className={w.activityLink} style={{ fontSize: 17, fontWeight: 700 }}>
                                    {job.title}
                                  </Link>
                                  <div className={w.mutedCaption}>{job.company_name}</div>
                                </div>
                              </div>
                            </div>

                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px 14px', fontSize: 12.5, color: 'var(--ds-ink-2)' }}>
                              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                                <MapPinIcon width={14} height={14} /> {job.location}
                              </span>
                              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                                <ClockIcon width={14} height={14} /> {employmentLabel(job.employment_type)}
                              </span>
                              {facts && <span>{experienceLabel(facts.min_experience_years)}</span>}
                            </div>

                            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 14, paddingTop: 2 }}>
                              <span style={{ fontSize: 12, color: 'var(--ds-muted)' }}>{t('m6.jobs.categoryFit')}</span>
                              {job.categories.slice(0, 3).map((cat) => (
                                <div key={cat.category} style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
                                  <ScoreRing score={cat.score} size={36} stroke={3} unit="" colorMode="emerald" />
                                  <span style={{ fontSize: 12.5, fontWeight: 500 }}>{t(`category.${cat.category}`)}</span>
                                </div>
                              ))}
                            </div>

                            <div className={w.rowBetween} style={{ borderTop: '1px solid var(--ds-line-soft)', paddingTop: 10 }}>
                              <span style={{ fontSize: 12, color: 'var(--ds-muted)' }}>
                                {job.deadline ? t('m6.jobs.closesOn', { date: formatDate(job.deadline) }) : t('common.always')}
                              </span>
                              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                                <button
                                  type="button"
                                  className={`${w.btnOutline} ${w.btnIcon}`}
                                  onClick={() => toggleSave(job.job_id)}
                                  aria-label={saved ? t('m6.jobs.removeBookmark') : t('m6.jobs.saveBookmark')}
                                >
                                  {saved ? <BookmarkFilledIcon width={14} height={14} /> : <BookmarkIcon width={14} height={14} />}
                                </button>
                                <Link to={detailUrl} className={`${w.btnEmerald} ${w.btnSm}`}>
                                  {t('m6.jobs.viewAndApply')}
                                </Link>
                              </div>
                            </div>
                          </div>

                          <div className={w.forestPanel}>
                            <ScoreRing score={job.match_score} size={74} stroke={4.5} unit="pts" surface="dark" colorMode="emerald" />
                            <strong style={{ fontSize: 13.5 }}>{bandLabel(job.match_level)}</strong>
                            <ul className={w.forestChecklist}>
                              <li>
                                <CheckIcon width={12} height={12} />
                                {prefsStatus === 'set'
                                  ? t('m6.jobs.prefPts', { n: Math.floor(job.preference_score) })
                                  : t('m6.jobs.prefUnset')}
                              </li>
                              {job.required_gate && (
                                <li>
                                  <CheckIcon width={12} height={12} />
                                  {t(`gate.status.${job.required_gate.status}`)}
                                </li>
                              )}
                            </ul>
                          </div>
                        </article>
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
                  const reco = !applied ? recoById.get(job.id) : undefined;
                  const detailUrl = generatePath(paths.jobDetail, { jobId: String(job.id) });
                  return (
                    <article key={job.id} className={w.twoPartCard}>
                      <div className={w.cardLeft}>
                        <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
                          <CompanyMonogram name={job.company_name} size={42} />
                          <div>
                            <Link to={detailUrl} style={{ fontSize: 17, fontWeight: 700, color: 'var(--ds-ink)', textDecoration: 'none' }}>
                              {job.title}
                            </Link>
                            <div style={{ fontSize: 12.5, color: 'var(--ds-muted)' }}>
                              {job.company_name} · {job.location} · {employmentLabel(job.employment_type)}
                            </div>
                          </div>
                        </div>
                        <div className={w.rowBetween} style={{ borderTop: '1px solid var(--ds-line-soft)', paddingTop: 10 }}>
                          <button type="button" className={`${w.btnOutline} ${w.btnSm}`} onClick={() => toggleSave(job.id)}>
                            {t('m6.jobs.remove')}
                          </button>
                          <Link to={applied ? paths.seeker.applications : detailUrl} className={`${w.btnEmerald} ${w.btnSm}`}>
                            {applied ? t('m6.jobs.trackApp') : t('m6.jobs.viewAndApply')}
                          </Link>
                        </div>
                      </div>
                      <div className={w.forestPanel}>
                        {applied ? (
                          <span style={{ fontSize: 12.5 }}>{t(`appStatus.${applied.status}`)}</span>
                        ) : reco ? (
                          <>
                            <ScoreRing score={reco.match_score} size={70} stroke={4} unit="pts" surface="dark" colorMode="emerald" />
                            <strong style={{ fontSize: 13 }}>{bandLabel(reco.match_level)}</strong>
                          </>
                        ) : (
                          <span style={{ fontSize: 12.5 }}>{t('m6.jobs.openRole')}</span>
                        )}
                      </div>
                    </article>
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
                  <article key={a.id} className={w.twoPartCard}>
                    <div className={w.cardLeft}>
                      <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
                        <CompanyMonogram name={a.company_name} size={42} />
                        <div>
                          <div className={w.chipRow} style={{ marginBottom: 4 }}>
                            <span className={w.pillMetaBlue}>{t('m6.dash.applied')}</span>
                          </div>
                          <Link
                            to={generatePath(paths.jobDetail, { jobId: String(a.job_id) })}
                            style={{ fontSize: 17, fontWeight: 700, color: 'var(--ds-ink)', textDecoration: 'none' }}
                          >
                            {a.job_title}
                          </Link>
                          <div style={{ fontSize: 12.5, color: 'var(--ds-muted)' }}>
                            {a.company_name} · {t('job.appliedOn', { date: formatDate(a.created_at) })}
                          </div>
                        </div>
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, paddingTop: 6 }}>
                        <Link to={generatePath(paths.seeker.jobPrep, { jobId: String(a.job_id) })} className={`${w.btnOutline} ${w.btnSm}`}>
                          {t('m6.jobs.prepare')}
                        </Link>
                        <Link to={paths.seeker.applications} className={`${w.btnInk} ${w.btnSm}`}>
                          {t('m6.jobs.trackApp')}
                        </Link>
                      </div>
                    </div>
                    <div className={w.forestPanel}>
                      <strong style={{ fontSize: 13.5 }}>{t(`appStatus.${a.status}`)}</strong>
                      <span style={{ fontSize: 12, color: 'var(--ds-on-match-muted)' }}>{t('m6.jobs.recruiterStatusNote')}</span>
                    </div>
                  </article>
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
                    <strong className={designStyles.insightsMetricVal}>{savedJobsList.length}</strong>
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
