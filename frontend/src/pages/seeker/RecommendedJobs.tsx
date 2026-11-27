import { useMemo, useState } from 'react';
import { generatePath, Link, useSearchParams } from 'react-router';
import { api } from '@/api/client';
import { useApi } from '@/api/useApi';
import { aiConsentWithdrawn, useAuth } from '@/auth/AuthContext';
import { AiBusy } from '@/components/common/Ai';
import { AiNotice } from '@/components/common/AiNotice';
import { AiInsightsPanel, CompanyMonogram, designStyles, ScoreRing } from '@/components/common/DesignBlocks';
import { deadlineLabel, experienceLabel, formatDate } from '@/components/common/format';
import { BookmarkFilledIcon, BookmarkIcon, CheckIcon, ClockIcon, MapPinIcon, RefreshIcon, UploadIcon } from '@/components/common/icons';
import { bandLabel, employmentLabel } from '@/components/common/Labels';
import { useSavedJobs } from '@/components/common/savedJobs';
import { Empty, Loading } from '@/components/common/States';
import { PreferenceUnsetNote, preferenceStatus } from '@/components/seeker/Match';
import SeekerGate from '@/components/seeker/SeekerGate';
import { t } from '@/i18n';
import { paths } from '@/routes/paths';
import type { ApplicationOut } from '@/types/application';
import type { JobListItem } from '@/types/job';
import type { RecommendedJob } from '@/types/recommendation';
import w from '@/styles/workspace.module.css';

type Tab = 'recommended' | 'saved' | 'applied';

/** Seeker AI Jobs view matching ui-design/Job seeker · AI Jobs.png with real recommendation + job + applied APIs. */
export default function RecommendedJobs() {
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const initialTab = params.get('tab');
  const [tab, setTab] = useState<Tab>(
    initialTab === 'saved' || initialTab === 'applied' ? initialTab : 'recommended',
  );
  const [filterText, setFilterText] = useState(params.get('q') ?? '');
  const [modeFilter, setModeFilter] = useState<string>(params.get('employment') ?? '');
  const [sortBy, setSortBy] = useState<'match' | 'deadline'>('match');

  const { savedIds, isSaved, toggleSave } = useSavedJobs();
  const { state: recoState, reload } = useApi(() => api.recommendations(50), []);
  const { state: prefsState } = useApi(() => api.myPreferences(), []);
  const { state: jobsState } = useApi(() => api.jobs({ limit: 100 }), []);
  const { state: appsState } = useApi(() => api.myApplications(), []);

  const prefs = prefsState.status === 'ok' ? prefsState.data : null;
  const prefsStatus = preferenceStatus(prefsState);
  const allJobs: JobListItem[] = jobsState.status === 'ok' ? jobsState.data.items : [];
  const apps: ApplicationOut[] = appsState.status === 'ok' ? appsState.data : [];
  const appliedByJobId = useMemo(() => new Map(apps.map((a) => [a.job_id, a])), [apps]);
  const jobById = useMemo(() => new Map(allJobs.map((j) => [j.id, j])), [allJobs]);

  const recos: RecommendedJob[] = recoState.status === 'ok' ? recoState.data.items : [];
  const recoById = useMemo(() => new Map(recos.map((r) => [r.job_id, r])), [recos]);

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
    return savedIds
      .map((id) => jobById.get(id))
      .filter((j): j is JobListItem => !!j)
      .filter((j) => (!modeFilter || j.employment_type === modeFilter) && (!q || j.title.toLowerCase().includes(q) || j.company_name.toLowerCase().includes(q)));
  }, [savedIds, jobById, filterText, modeFilter]);

  const filteredApplied = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    return apps.filter((a) => !q || a.job_title.toLowerCase().includes(q) || a.company_name.toLowerCase().includes(q));
  }, [apps, filterText]);

  const topTwo = recos.slice(0, 2);

  return (
    <div className={w.page}>
      <header className={w.head}>
        <div>
          <h1 className={w.title}>AI Jobs</h1>
          <p className={w.subtitle}>
            {recos.length} roles matched to your CV · {apps.length} applied · {savedIds.length} saved
          </p>
        </div>
        <div className={w.headActions}>
          <button type="button" className={w.btnOutline} onClick={reload}>
            <RefreshIcon width={14} height={14} />
            Refresh
          </button>
          <Link to={paths.seeker.cv} className={w.btnEmerald}>
            <UploadIcon width={15} height={15} />
            Update CV
          </Link>
        </div>
      </header>

      <div className={w.twoCol}>
        <section className={w.listSurface} aria-label="Matched jobs list">
          <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
            <div className={designStyles.segmented}>
              <button type="button" className={designStyles.segBtn} data-active={tab === 'recommended'} onClick={() => changeTab('recommended')}>
                Recommended <span className={designStyles.segCount}>{recos.length}</span>
              </button>
              <button type="button" className={designStyles.segBtn} data-active={tab === 'saved'} onClick={() => changeTab('saved')}>
                Saved <span className={designStyles.segCount}>{savedJobsList.length}</span>
              </button>
              <button type="button" className={designStyles.segBtn} data-active={tab === 'applied'} onClick={() => changeTab('applied')}>
                Applied <span className={designStyles.segCount}>{apps.length}</span>
              </button>
            </div>

            <select
              className={w.filterSelect}
              style={{ width: 'auto', height: 34, borderRadius: 999, background: '#ffffff' }}
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as 'match' | 'deadline')}
              aria-label="Sort jobs"
            >
              <option value="match">Best match</option>
              <option value="deadline">Closing soon</option>
            </select>
          </div>

          <div className={w.chipRow}>
            {[
              ['', 'All'],
              ['full_time', 'Full-time'],
              ['contract', 'Contract'],
              ['intern', 'Internship'],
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
            <input
              type="search"
              className={w.filterInput}
              style={{ width: 210, height: 32, borderRadius: 999, background: '#ffffff' }}
              placeholder="Filter by title or company"
              value={filterText}
              onChange={(e) => setFilterText(e.target.value)}
            />
          </div>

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
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <AiBusy as="span">{t('reco.pending', { n: recoState.data.pending_count })}</AiBusy>
                    </div>
                  )}
                  {filteredRecos.length === 0 ? (
                    <Empty
                      icon="blocked"
                      title="No matching recommendations"
                      body={t('reco.empty.body')}
                      action={<Link to={paths.seeker.settings} className={w.btnInk}>{t('reco.empty.action')}</Link>}
                    />
                  ) : (
                    filteredRecos.map((job) => {
                      const facts = jobById.get(job.job_id);
                      const detailUrl = generatePath(paths.jobDetail, { jobId: String(job.job_id) });
                      const saved = isSaved(job.job_id);
                      return (
                        <article key={job.job_id} className={w.twoPartCard}>
                          <div className={w.cardLeft}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
                              <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start', minWidth: 0 }}>
                                <CompanyMonogram name={job.company_name} size={42} />
                                <div style={{ minWidth: 0 }}>
                                  <div className={w.chipRow} style={{ gap: 6, marginBottom: 4 }}>
                                    <span className={w.pillMetaTag}>{deadlineLabel({ deadline: job.deadline, expired: false })}</span>
                                    <span className={w.pillMetaGray}>Not applied</span>
                                  </div>
                                  <Link to={detailUrl} style={{ fontSize: 17, fontWeight: 700, color: 'var(--ds-ink)', textDecoration: 'none' }}>
                                    {job.title}
                                  </Link>
                                  <div style={{ fontSize: 12.5, color: 'var(--ds-muted)', marginTop: 2 }}>{job.company_name}</div>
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
                              <span style={{ fontSize: 12, color: 'var(--ds-muted)' }}>Category fit</span>
                              {job.categories.slice(0, 3).map((cat) => (
                                <div key={cat.category} style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
                                  <ScoreRing score={cat.score} size={36} stroke={3} colorMode="emerald" />
                                  <span style={{ fontSize: 12.5, fontWeight: 500 }}>{t(`category.${cat.category}`)}</span>
                                </div>
                              ))}
                            </div>

                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, borderTop: '1px solid var(--ds-line-soft)', paddingTop: 10 }}>
                              <span style={{ fontSize: 12, color: 'var(--ds-muted)' }}>
                                {job.deadline ? `Closes ${formatDate(job.deadline)}` : 'Open until filled'}
                              </span>
                              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                                <button
                                  type="button"
                                  className={w.btnOutline}
                                  style={{ width: 34, height: 34, padding: 0 }}
                                  onClick={() => toggleSave(job.job_id)}
                                  aria-label={saved ? 'Remove bookmark' : 'Save job'}
                                >
                                  {saved ? <BookmarkFilledIcon width={14} height={14} /> : <BookmarkIcon width={14} height={14} />}
                                </button>
                                <Link to={detailUrl} className={w.btnEmerald} style={{ height: 34, padding: '0 16px' }}>
                                  View and apply
                                </Link>
                              </div>
                            </div>
                          </div>

                          <div className={w.forestPanel}>
                            <ScoreRing score={job.match_score} size={74} stroke={4.5} surface="dark" colorMode="emerald" />
                            <strong style={{ fontSize: 13.5 }}>{bandLabel(job.match_level)}</strong>
                            <ul className={w.forestChecklist}>
                              <li>
                                <CheckIcon width={12} height={12} />
                                {prefsStatus === 'set' ? `Pref ${Math.floor(job.preference_score)}%` : 'Pref: Not set'}
                              </li>
                              {job.required_gate && (
                                <li>
                                  <CheckIcon width={12} height={12} />
                                  Gate: {job.required_gate.status}
                                </li>
                              )}
                            </ul>
                          </div>
                        </article>
                      );
                    })
                  )}
                  <AiNotice notice={recoState.data.notice} />
                </>
              )}
            </>
          )}

          {tab === 'saved' && (
            <>
              {savedJobsList.length === 0 ? (
                <div className={w.card} style={{ textAlign: 'center', padding: 32 }}>
                  <p style={{ margin: 0, fontWeight: 600 }}>No saved jobs yet</p>
                  <p style={{ margin: '6px 0 0', fontSize: 13, color: 'var(--ds-muted)' }}>
                    Click the bookmark icon on any role to save it here.
                  </p>
                </div>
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
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderTop: '1px solid var(--ds-line-soft)', paddingTop: 10 }}>
                          <button type="button" className={w.btnOutline} style={{ height: 32, padding: '0 12px' }} onClick={() => toggleSave(job.id)}>
                            Remove
                          </button>
                          <Link to={applied ? paths.seeker.applications : detailUrl} className={w.btnEmerald} style={{ height: 34, padding: '0 16px' }}>
                            {applied ? 'Track application' : 'View and apply'}
                          </Link>
                        </div>
                      </div>
                      <div className={w.forestPanel}>
                        {applied ? (
                          <span style={{ fontSize: 12.5 }}>Applied · {applied.status}</span>
                        ) : reco ? (
                          <>
                            <ScoreRing score={reco.match_score} size={70} stroke={4} surface="dark" colorMode="emerald" />
                            <strong style={{ fontSize: 13 }}>{bandLabel(reco.match_level)}</strong>
                          </>
                        ) : (
                          <span style={{ fontSize: 12.5 }}>Open role</span>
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
                <div className={w.card} style={{ textAlign: 'center', padding: 32 }}>
                  <p style={{ margin: 0, fontWeight: 600 }}>No applications yet</p>
                  <p style={{ margin: '6px 0 0', fontSize: 13, color: 'var(--ds-muted)' }}>
                    Apply to a role to track status here (per D43, match scores are hidden after applying).
                  </p>
                </div>
              ) : (
                filteredApplied.map((a) => (
                  <article key={a.id} className={w.twoPartCard}>
                    <div className={w.cardLeft}>
                      <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
                        <CompanyMonogram name={a.company_name} size={42} />
                        <div>
                          <div className={w.chipRow} style={{ marginBottom: 4 }}>
                            <span className={w.pillMetaBlue}>Applied</span>
                          </div>
                          <Link
                            to={generatePath(paths.jobDetail, { jobId: String(a.job_id) })}
                            style={{ fontSize: 17, fontWeight: 700, color: 'var(--ds-ink)', textDecoration: 'none' }}
                          >
                            {a.job_title}
                          </Link>
                          <div style={{ fontSize: 12.5, color: 'var(--ds-muted)' }}>
                            {a.company_name} · Applied {formatDate(a.created_at)}
                          </div>
                        </div>
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, paddingTop: 6 }}>
                        <Link to={generatePath(paths.seeker.jobPrep, { jobId: String(a.job_id) })} className={w.btnOutline} style={{ height: 32, padding: '0 14px' }}>
                          Prepare
                        </Link>
                        <Link to={paths.seeker.applications} className={w.btnInk} style={{ height: 32, padding: '0 14px' }}>
                          Track application
                        </Link>
                      </div>
                    </div>
                    <div className={w.forestPanel}>
                      <strong style={{ fontSize: 13.5, textTransform: 'capitalize' }}>{a.status.replace('_', ' ')}</strong>
                      <span style={{ fontSize: 11.5, color: 'rgb(255 255 255 / 0.72)' }}>
                        Recruiter status (D43)
                      </span>
                    </div>
                  </article>
                ))
              )}
            </>
          )}
        </section>

        <AiInsightsPanel
          title="AI Insights"
          subtitle="Answers from your matched jobs and CV"
          headerAction={
            <Link to={paths.seeker.settings} className={w.btnOutline} style={{ height: 30, padding: '0 12px', fontSize: 12 }}>
              Preferences
            </Link>
          }
        >
          <div className={designStyles.insightsBubble}>
            CareerSync ranks jobs using each company’s own criteria plus your preferences, without exposing company weights.
          </div>

          {user && aiConsentWithdrawn(user) ? (
            <div className={designStyles.insightsCard}>
              <p style={{ margin: 0, fontSize: 13 }}>{t('match.noConsent')}</p>
            </div>
          ) : (
            <div className={designStyles.insightsCard}>
              <p style={{ margin: 0, fontSize: 13, fontWeight: 600 }}>
                {topTwo.length > 0
                  ? `${topTwo.length} top matches ready to review`
                  : 'Upload & confirm your CV to unlock matches'}
              </p>
              {topTwo.map((job) => (
                <div
                  key={job.job_id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 10,
                    padding: 10,
                    borderRadius: 12,
                    border: '1px solid var(--ds-line)',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                    <CompanyMonogram name={job.company_name} size={32} />
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: 12.5, fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {job.title} · {job.company_name}
                      </div>
                      <div style={{ fontSize: 11.5, color: 'var(--ds-muted)' }}>
                        {Math.floor(job.match_score)}% · {employmentLabel(job.employment_type)}
                      </div>
                    </div>
                  </div>
                  <Link
                    to={generatePath(paths.jobDetail, { jobId: String(job.job_id) })}
                    className={w.btnOutline}
                    style={{ height: 28, padding: '0 10px', fontSize: 12 }}
                  >
                    Open
                  </Link>
                </div>
              ))}
              {prefsStatus === 'unset' && <PreferenceUnsetNote />}
              {prefs && !prefs.profile_public && (
                <p style={{ margin: 0, fontSize: 12, color: 'var(--ds-muted)' }}>
                  Talent pool is off. <Link to={paths.seeker.settings}>Turn on in Settings</Link> so recruiters can send anonymous offers.
                </p>
              )}
            </div>
          )}

          <div className={designStyles.insightsChips}>
            <Link to={paths.seeker.cv} className={designStyles.insightsChip}>Review my CV</Link>
            <Link to={paths.seeker.interviews} className={designStyles.insightsChip}>Practice AI interview</Link>
            <Link to={paths.seeker.settings} className={designStyles.insightsChip}>Edit preferences</Link>
          </div>
        </AiInsightsPanel>
      </div>
    </div>
  );
}
