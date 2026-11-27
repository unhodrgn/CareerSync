import { useMemo, useState, type FormEvent } from 'react';
import { generatePath, Link, useNavigate } from 'react-router';
import { api } from '@/api/client';
import { errorCode } from '@/api/errors';
import { useApi } from '@/api/useApi';
import { useAuth } from '@/auth/AuthContext';
import { AiNotice } from '@/components/common/AiNotice';
import { CompanyMonogram, designStyles } from '@/components/common/DesignBlocks';
import { formatDate } from '@/components/common/format';
import { ArrowRightIcon, BookmarkFilledIcon, BookmarkIcon, CheckIcon, DocumentIcon, SearchIcon } from '@/components/common/icons';
import { ApplicationStatusTag, employmentLabel } from '@/components/common/Labels';
import { useSavedJobs } from '@/components/common/savedJobs';
import { ErrorPanel, Loading } from '@/components/common/States';
import { ScoreGuide } from '@/components/seeker/Match';
import { t } from '@/i18n';
import { APPLICATION_STATUSES, type ApplicationOut } from '@/types/application';
import type { CvOut } from '@/types/cv';
import type { JobListItem } from '@/types/job';
import type { RecommendationList, RecommendedJob } from '@/types/recommendation';
import type { SeekerOffer } from '@/types/talent';
import { paths } from '@/routes/paths';
import w from '@/styles/workspace.module.css';

interface DashboardData {
  jobs: JobListItem[];
  applications: ApplicationOut[];
  cv: CvOut | null;
  offers: SeekerOffer[];
  recos: RecommendationList | null;
}

async function loadDashboard(): Promise<DashboardData> {
  const [jobPage, applications, cv, offers, recos] = await Promise.all([
    api.jobs({ limit: 50 }),
    api.myApplications(),
    api.myCv().catch((e: unknown) => (errorCode(e) === 'CV_NOT_FOUND' ? null : Promise.reject(e))),
    api.myOffers().catch(() => [] as SeekerOffer[]),
    api.recommendations(20).catch(() => null),
  ]);
  return { jobs: jobPage.items, applications, cv, offers, recos };
}

/** Seeker Dashboard matching ui-design/Job seeker 쨌 Dashboard.png using 100% live API data. */
export default function Dashboard() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const { state, reload } = useApi(loadDashboard, [user?.id]);
  const { isSaved, toggleSave } = useSavedJobs();

  const [q, setQ] = useState('');
  const [loc, setLoc] = useState('');
  const [exp, setExp] = useState('');
  const [emp, setEmp] = useState('');
  const [modeFilter, setModeFilter] = useState<'all' | 'full_time' | 'contract' | 'intern'>('all');

  const data = state.status === 'ok' ? state.data : null;

  const weeklyTrend = useMemo(() => {
    const apps = data?.applications ?? [];
    if (apps.length === 0) return [];
    const buckets = new Map<string, number>();
    for (const a of apps) {
      const label = new Date(a.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
      buckets.set(label, (buckets.get(label) ?? 0) + 1);
    }
    return Array.from(buckets.entries()).slice(-7);
  }, [data?.applications]);

  if (state.status === 'loading') {
    return (
      <div className={w.page}>
        <Loading rows={6} />
      </div>
    );
  }
  if (state.status === 'error' || !data) {
    return (
      <div className={w.page}>
        <ErrorPanel error={state.status === 'error' ? state.error : null} onRetry={reload} />
      </div>
    );
  }

  const appliedIds = new Set(data.applications.map((a) => a.job_id));
  const recos: RecommendedJob[] = data.recos?.items ?? [];
  const locations = [...new Set(data.jobs.map((j) => j.location).filter(Boolean))].sort();
  const highMatches = recos.filter((r) => r.match_score >= 80).length;
  const interviewApps = data.applications.filter((a) => a.status === 'interview').length;
  const pendingOffers = data.offers.filter((o) => o.status === 'pending').length;

  const filteredRecos = recos.filter((r) => modeFilter === 'all' || r.employment_type === modeFilter).slice(0, 6);
  const fallbackJobs = data.jobs.filter((j) => modeFilter === 'all' || j.employment_type === modeFilter).slice(0, 6);

  const onSearch = (e: FormEvent) => {
    e.preventDefault();
    const params = new URLSearchParams();
    if (q.trim()) params.set('q', q.trim());
    if (loc) params.set('location', loc);
    if (exp) params.set('experience', exp);
    if (emp) params.set('employment', emp);
    const qs = params.toString();
    navigate(qs ? `${paths.seeker.jobs}?${qs}` : paths.seeker.jobs);
  };

  const cvStatus = data.cv
    ? data.cv.confirmed
      ? t('m6.dash.cvConfirmed', { v: data.cv.version })
      : t('m6.dash.cvDraft', { v: data.cv.version })
    : t('m6.dash.cvNoneShort');
  const needsOnboarding = !data.cv || !data.cv.confirmed;

  return (
    <div className={w.page}>
      <div className={w.rowBetween}>
        <div>
          {user && <h2 className={w.welcome}>{t('m6.dash.welcome', { name: user.display_name })}</h2>}
          <p className={w.subtitle} style={{ margin: user ? '4px 0 0' : 0 }}>
            {t('m6.dash.subtitle', { recos: recos.length, cvStatus, apps: data.applications.length })}
          </p>
        </div>
        <div className={w.headActions}>
          <Link to={paths.seeker.applications} className={w.btnOutline}>
            {t('m6.dash.reviewApps')}
          </Link>
          <Link to={paths.seeker.jobs} className={w.btnInk}>
            <SearchIcon width={15} height={15} />
            {t('m6.dash.findJobs')}
          </Link>
        </div>
      </div>

      {needsOnboarding && (
        <section className={w.onboardCard} aria-label={t('m6.dash.onboardTitle')}>
          <div className={w.rowBetween}>
            <div>
              <h2 className={w.sectionTitleMd}>{t('m6.dash.onboardTitle')}</h2>
              <p className={w.mutedCaption}>{t('m6.dash.onboardLead')}</p>
            </div>
          </div>
          <ol className={w.onboardSteps}>
            <li>
              <Link to={paths.seeker.cv} className={w.onboardStep}>
                <span>1. {t('m6.dash.onboardStep1')}</span>
                {data.cv ? <CheckIcon width={16} height={16} style={{ color: 'var(--ds-emerald-text)' }} /> : <ArrowRightIcon width={15} height={15} />}
              </Link>
            </li>
            <li>
              <Link to={paths.seeker.cv} className={w.onboardStep}>
                <span>2. {t('m6.dash.onboardStep2')}</span>
                {data.cv?.confirmed ? <CheckIcon width={16} height={16} style={{ color: 'var(--ds-emerald-text)' }} /> : <ArrowRightIcon width={15} height={15} />}
              </Link>
            </li>
            <li>
              <Link to={paths.seeker.preferences} className={w.onboardStep}>
                <span>3. {t('m6.dash.onboardStep3')}</span>
                <ArrowRightIcon width={15} height={15} />
              </Link>
            </li>
          </ol>
        </section>
      )}

      <form className={w.filterBar} onSubmit={onSearch} role="search">
        <label className={w.filterField}>
          <span className={w.filterLabel}>{t('m6.dash.keywordLabel')}</span>
          <input
            type="search"
            className={w.filterInput}
            placeholder={t('m6.dash.keywordPlaceholder')}
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </label>
        <label className={w.filterField}>
          <span className={w.filterLabel}>{t('m6.dash.location')}</span>
          <select className={w.filterSelect} value={loc} onChange={(e) => setLoc(e.target.value)}>
            <option value="">{t('m6.dash.anywhere')}</option>
            {locations.map((l) => (
              <option key={l} value={l}>{l}</option>
            ))}
          </select>
        </label>
        <label className={w.filterField}>
          <span className={w.filterLabel}>{t('m6.dash.experience')}</span>
          <select className={w.filterSelect} value={exp} onChange={(e) => setExp(e.target.value)}>
            <option value="">{t('m6.dash.anyLevel')}</option>
            <option value="entry">{t('common.newcomer')}</option>
            <option value="experienced">{t('jobs.filter.experienced')}</option>
          </select>
        </label>
        <label className={w.filterField}>
          <span className={w.filterLabel}>{t('m6.dash.jobType')}</span>
          <select className={w.filterSelect} value={emp} onChange={(e) => setEmp(e.target.value)}>
            <option value="">{t('m6.dash.allTypes')}</option>
            <option value="full_time">{t('employment.full_time')}</option>
            <option value="contract">{t('employment.contract')}</option>
            <option value="intern">{t('employment.intern')}</option>
          </select>
        </label>
        <button type="submit" className={w.btnInk}>
          <SearchIcon width={15} height={15} />
          {t('m6.dash.search')}
        </button>
      </form>

      <section className={w.kpiGrid} aria-label={t('m6.dash.title')}>
        <div className={w.kpiCard}>
          <span className={w.kpiLabel}>{t('m6.dash.kpiActiveApps')}</span>
          <strong className={w.kpiVal}>{data.applications.length}</strong>
          <span className={w.kpiSub}>{t('m6.dash.kpiInReview', { n: data.applications.filter((a) => a.status === 'reviewing').length })}</span>
        </div>
        <div className={w.kpiCard}>
          <span className={w.kpiLabel}>{t('m6.dash.kpiStrongMatches')}</span>
          <strong className={w.kpiVal}>{highMatches}</strong>
          <span className={w.kpiSubGreen}>{t('m6.dash.kpiTotalMatched', { n: recos.length })}</span>
        </div>
        <div className={w.kpiCard}>
          <span className={w.kpiLabel}>{t('m6.dash.kpiInterviewStage')}</span>
          <strong className={w.kpiVal}>{interviewApps}</strong>
          <span className={w.kpiSub}>
            <Link to={paths.seeker.interviews} className={w.accentLink}>
              {t('m6.dash.kpiPracticeRoom')}
            </Link>
          </span>
        </div>
        <div className={w.kpiCard}>
          <span className={w.kpiLabel}>{t('m6.dash.kpiPendingOffers')}</span>
          <strong className={w.kpiVal}>{pendingOffers}</strong>
          <span className={w.kpiSub}>{t('m6.dash.kpiTotalOffers', { n: data.offers.length })}</span>
        </div>
      </section>

      <div className={w.dashBody}>
        <aside className={w.dashSide}>
          <section className={w.card} style={{ display: 'grid', gap: 12, textAlign: 'center' }}>
            <h2 style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>{t('m6.dash.cvCardTitle')}</h2>
            <p style={{ margin: 0, fontSize: 12.5, color: 'var(--ds-muted)' }}>
              {t('m6.dash.cvCardDesc')}
            </p>
            <div
              style={{
                background: 'var(--ds-sunken)',
                borderRadius: 14,
                padding: '18px 14px',
                display: 'grid',
                gap: 6,
                justifyItems: 'center',
              }}
            >
              <DocumentIcon width={24} height={24} style={{ color: 'var(--ds-muted)' }} />
              <span style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--ds-ink)' }}>
                {data.cv ? data.cv.file_name : t('m6.dash.cvNoneShort')}
              </span>
              <span style={{ fontSize: 11.5, color: 'var(--ds-muted)' }}>
                {data.cv
                  ? t('m6.dash.cvSkills', { v: data.cv.version, n: data.cv.profile.skills.length })
                  : t('m6.dash.cvLimits')}
              </span>
            </div>
            <Link to={paths.seeker.cv} className={w.btnInk} style={{ width: '100%' }}>
              {data.cv ? t('m6.dash.cvAnalyze') : t('m6.dash.cvUpload')}
            </Link>
          </section>

          <section className={w.card}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
              <h2 style={{ margin: 0, fontSize: 15, fontWeight: 700 }}>{t('m6.dash.stageTitle')}</h2>
              <span style={{ fontSize: 12, color: 'var(--ds-muted)' }}>{t('m6.dash.totalCount', { n: data.applications.length })}</span>
            </div>
            <div className={w.stageList}>
              {APPLICATION_STATUSES.map((st) => {
                const count = data.applications.filter((a) => a.status === st).length;
                const pct = data.applications.length > 0 ? Math.round((count / data.applications.length) * 100) : 0;
                return (
                  <div key={st} className={w.stageRow}>
                    <div className={w.stageMeta}>
                      <span>{t(`appStatus.${st}`)}</span>
                      <strong>{count}</strong>
                    </div>
                    <div className={w.stageTrack}>
                      <div className={st === 'submitted' ? w.stageFillInk : w.stageFill} style={{ width: `${Math.max(pct, count > 0 ? 10 : 0)}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        </aside>

        <section className={w.stackMd}>
          <div className={w.rowBetween}>
            <h2 style={{ margin: 0, fontSize: 17, fontWeight: 700 }}>
              {recos.length > 0 ? t('m6.dash.recommendedRoles') : t('m6.dash.openRoles')}
            </h2>
            <div className={designStyles.segmented} role="tablist" aria-label={t('m6.dash.jobType')}>
              {(['all', 'full_time', 'contract', 'intern'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  role="tab"
                  aria-selected={modeFilter === m}
                  className={designStyles.segBtn}
                  data-active={modeFilter === m}
                  onClick={() => setModeFilter(m)}
                >
                  {m === 'all' ? t('m6.dash.all') : employmentLabel(m)}
                </button>
              ))}
            </div>
          </div>

          {filteredRecos.length > 0 ? (
            <>
              <div className={w.roleGrid}>
                {filteredRecos.map((job) => {
                  const saved = isSaved(job.job_id);
                  const detailUrl = generatePath(paths.jobDetail, { jobId: String(job.job_id) });
                  return (
                    <article key={job.job_id} className={w.roleCard}>
                      <div className={w.rowBetween} style={{ gap: 8 }}>
                        <CompanyMonogram name={job.company_name} size={34} />
                        <span className={w.pillMetaGray}>
                          {job.deadline ? formatDate(job.deadline) : t('m6.dash.open')}
                        </span>
                        <button
                          type="button"
                          onClick={() => toggleSave(job.job_id)}
                          aria-label={saved ? t('m6.jobs.removeBookmark') : t('m6.jobs.saveBookmark')}
                          className={`${w.btnOutline} ${w.btnIcon}`}
                        >
                          {saved ? <BookmarkFilledIcon width={14} height={14} /> : <BookmarkIcon width={14} height={14} />}
                        </button>
                      </div>

                      <div>
                        <p style={{ margin: '6px 0 4px', fontSize: 12, color: 'var(--ds-muted)' }}>
                          {job.company_name} 쨌 <span style={{ color: 'var(--ds-emerald-text)' }}>{t('m6.dash.notApplied')}</span>
                        </p>
                        <h3 style={{ margin: 0, fontSize: 16.5, fontWeight: 700, lineHeight: 1.25 }}>
                          {job.title}
                        </h3>
                        <p style={{ margin: '6px 0 0', fontSize: 12.5, color: 'var(--ds-muted)' }}>
                          {employmentLabel(job.employment_type)} 쨌 {job.location}
                        </p>
                      </div>

                      <div className={w.rowBetween} style={{ paddingTop: 6 }}>
                        <span style={{ fontSize: 13.5, fontWeight: 700, fontVariantNumeric: 'tabular-nums', color: 'var(--ds-ink)' }}>
                          {Math.floor(job.match_score)}{t('match.points')}
                        </span>
                        <Link to={detailUrl} className={`${w.btnInk} ${w.btnSm}`}>
                          {t('m6.dash.details')}
                        </Link>
                      </div>
                    </article>
                  );
                })}
              </div>
              {data.recos?.notice && <AiNotice notice={data.recos.notice} />}
              <ScoreGuide />
            </>
          ) : (
            <div className={w.roleGrid}>
              {fallbackJobs.map((job) => {
                const applied = appliedIds.has(job.id);
                const saved = isSaved(job.id);
                const detailUrl = generatePath(paths.jobDetail, { jobId: String(job.id) });
                return (
                  <article key={job.id} className={w.roleCard}>
                    <div className={w.rowBetween} style={{ gap: 8 }}>
                      <CompanyMonogram name={job.company_name} size={34} />
                      <button
                        type="button"
                        onClick={() => toggleSave(job.id)}
                        aria-label={saved ? t('m6.jobs.removeBookmark') : t('m6.jobs.saveBookmark')}
                        className={`${w.btnOutline} ${w.btnIcon}`}
                      >
                        {saved ? <BookmarkFilledIcon width={14} height={14} /> : <BookmarkIcon width={14} height={14} />}
                      </button>
                    </div>
                    <div>
                      <p style={{ margin: '6px 0 4px', fontSize: 12, color: 'var(--ds-muted)' }}>
                        {job.company_name} 쨌 {applied ? t('m6.dash.applied') : t('m6.dash.notApplied')}
                      </p>
                      <h3 style={{ margin: 0, fontSize: 16.5, fontWeight: 700, lineHeight: 1.25 }}>{job.title}</h3>
                      <p style={{ margin: '6px 0 0', fontSize: 12.5, color: 'var(--ds-muted)' }}>
                        {employmentLabel(job.employment_type)} 쨌 {job.location}
                      </p>
                    </div>
                    <div className={w.rowBetween} style={{ paddingTop: 6 }}>
                      <span style={{ fontSize: 12.5, color: 'var(--ds-muted)' }}>
                        {t('m6.dash.criteriaCount', { n: job.criteria_count })}
                      </span>
                      <Link to={detailUrl} className={`${w.btnInk} ${w.btnSm}`}>
                        {t('m6.dash.details')}
                      </Link>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </div>

      <div className={w.dashBottom}>
        <section className={w.card} style={{ display: 'grid', gap: 12 }}>
          <div className={w.rowBetween}>
            <div>
              <h2 style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>{t('m6.dash.activityTitle')}</h2>
              <p style={{ margin: '3px 0 0', fontSize: 12.5, color: 'var(--ds-muted)' }}>
                {t('m6.dash.activitySub', { apps: data.applications.length, recos: recos.length })}
              </p>
            </div>
            <Link to={paths.seeker.jobs} className={`${w.btnOutline} ${w.btnSm}`}>
              {t('m6.dash.viewMatches')}
            </Link>
          </div>
          {weeklyTrend.length > 0 ? (
            <svg viewBox="0 0 600 150" width="100%" height="150" aria-label={t('m6.dash.activityTitle')}>
              <defs>
                <linearGradient id="seekerChartFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="var(--ds-emerald)" stopOpacity="0.22" />
                  <stop offset="100%" stopColor="var(--ds-emerald)" stopOpacity="0" />
                </linearGradient>
              </defs>
              {[30, 70, 110].map((y) => (
                <line key={y} x1="20" y1={y} x2="580" y2={y} stroke="var(--color-line-soft)" strokeWidth="1" />
              ))}
              {(() => {
                const maxVal = Math.max(2, ...weeklyTrend.map(([, c]) => c));
                const pts = weeklyTrend.map(([, c], i) => {
                  const x = weeklyTrend.length === 1 ? 300 : 30 + (i * 540) / (weeklyTrend.length - 1);
                  const y = 115 - (c / maxVal) * 85;
                  return [x, y] as const;
                });
                const lineD = pts.map(([x, y], i) => `${i === 0 ? 'M' : 'L'} ${x} ${y}`).join(' ');
                const areaD = `${lineD} L ${pts[pts.length - 1][0]} 120 L ${pts[0][0]} 120 Z`;
                return (
                  <>
                    <path d={areaD} fill="url(#seekerChartFill)" />
                    <path d={lineD} fill="none" stroke="var(--ds-emerald)" strokeWidth="2.5" strokeLinecap="round" />
                    {pts.map(([x, y], idx) => (
                      <g key={weeklyTrend[idx][0]}>
                        <circle cx={x} cy={y} r="4.5" fill="var(--ds-surface)" stroke="var(--ds-emerald)" strokeWidth="2.2" />
                        <text x={x} y="140" textAnchor="middle" fontSize="11" fill="var(--ds-muted)">
                          {weeklyTrend[idx][0]}
                        </text>
                      </g>
                    ))}
                  </>
                );
              })()}
            </svg>
          ) : (
            <div style={{ display: 'grid', gap: 10, justifyItems: 'start', padding: '12px 0' }}>
              <p style={{ margin: 0, fontSize: 13, color: 'var(--ds-muted)' }}>
                {t('m6.dash.noActivity')}
              </p>
              <Link to={paths.seeker.jobs} className={`${w.btnOutline} ${w.btnSm}`}>
                {t('m6.dash.noActivityBtn')}
              </Link>
            </div>
          )}
        </section>

        <section className={w.card} style={{ display: 'grid', gap: 12, alignContent: 'start' }}>
          <div className={w.rowBetween}>
            <h2 style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>{t('m6.cJobs.recentActivity')}</h2>
            <Link to={paths.seeker.applications} style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--ds-accent-text)', textDecoration: 'none' }}>
              {t('m6.dash.reviewApps')}
            </Link>
          </div>
          {data.applications.length === 0 && data.offers.length === 0 ? (
            <p style={{ margin: 0, fontSize: 13, color: 'var(--ds-muted)' }}>{t('m6.dash.noActivity')}</p>
          ) : (
            <ul style={{ margin: 0, padding: 0, listStyle: 'none', display: 'grid', gap: 12 }}>
              {data.offers.slice(0, 2).map((o) => (
                <li key={`offer-${o.offer_id}`} style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
                  <span style={{ width: 7, height: 7, borderRadius: '50%', background: 'var(--ds-emerald)', marginTop: 6, flex: 'none' }} />
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 13, fontWeight: 600 }}>
                      {o.company_name}{o.job ? ` 쨌 ${o.job.title}` : ''}
                    </div>
                    <div style={{ fontSize: 11.5, color: 'var(--ds-muted)' }}>{formatDate(o.created_at)}</div>
                  </div>
                </li>
              ))}
              {data.applications.slice(0, 4).map((a) => (
                <li key={a.id} style={{ display: 'flex', gap: 10, alignItems: 'flex-start', justifyContent: 'space-between' }}>
                  <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start', minWidth: 0 }}>
                    <span style={{ width: 7, height: 7, borderRadius: '50%', background: 'var(--ds-blue)', marginTop: 6, flex: 'none' }} />
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: 13, fontWeight: 500 }}>
                        {a.company_name} 쨌 {a.job_title}
                      </div>
                      <div style={{ fontSize: 11.5, color: 'var(--ds-muted)' }}>{formatDate(a.created_at)}</div>
                    </div>
                  </div>
                  <ApplicationStatusTag status={a.status} />
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
