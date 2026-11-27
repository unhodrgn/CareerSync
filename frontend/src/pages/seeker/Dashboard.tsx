import { useMemo, useState, type FormEvent } from 'react';
import { generatePath, Link, useNavigate } from 'react-router';
import { api } from '@/api/client';
import { errorCode } from '@/api/errors';
import { useApi } from '@/api/useApi';
import { useAuth } from '@/auth/AuthContext';
import { AiNotice } from '@/components/common/AiNotice';
import { CompanyMonogram, designStyles } from '@/components/common/DesignBlocks';
import { formatDate } from '@/components/common/format';
import { BookmarkFilledIcon, BookmarkIcon, DocumentIcon, SearchIcon } from '@/components/common/icons';
import { ApplicationStatusTag, employmentLabel } from '@/components/common/Labels';
import { useSavedJobs } from '@/components/common/savedJobs';
import { ErrorPanel, Loading } from '@/components/common/States';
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

/** Seeker Dashboard matching ui-design/Job seeker · Dashboard.png using 100% live API data. */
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

  return (
    <div className={w.page}>
      <header className={w.head}>
        <div>
          <h1 className={w.title}>Job search overview</h1>
          <p className={w.subtitle}>
            {recos.length} recommended matches · {data.cv ? (data.cv.confirmed ? `CV v${data.cv.version} confirmed` : `CV v${data.cv.version} draft`) : 'No CV uploaded yet'} · {data.applications.length} applications
          </p>
        </div>
        <div className={w.headActions}>
          <Link to={paths.seeker.applications} className={w.btnOutline}>
            Review applications
          </Link>
          <Link to={paths.seeker.jobs} className={w.btnInk}>
            <SearchIcon width={15} height={15} />
            Find jobs
          </Link>
        </div>
      </header>

      <form className={w.filterBar} onSubmit={onSearch} role="search">
        <label className={w.filterField}>
          <span className={w.filterLabel}>Job title or keywords</span>
          <input
            type="search"
            className={w.filterInput}
            placeholder="e.g. Backend, Java, Spring"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </label>
        <label className={w.filterField}>
          <span className={w.filterLabel}>Location</span>
          <select className={w.filterSelect} value={loc} onChange={(e) => setLoc(e.target.value)}>
            <option value="">Anywhere</option>
            {locations.map((l) => (
              <option key={l} value={l}>{l}</option>
            ))}
          </select>
        </label>
        <label className={w.filterField}>
          <span className={w.filterLabel}>Experience level</span>
          <select className={w.filterSelect} value={exp} onChange={(e) => setExp(e.target.value)}>
            <option value="">Any level</option>
            <option value="entry">Entry level</option>
            <option value="experienced">Experienced</option>
          </select>
        </label>
        <label className={w.filterField}>
          <span className={w.filterLabel}>Job type</span>
          <select className={w.filterSelect} value={emp} onChange={(e) => setEmp(e.target.value)}>
            <option value="">All types</option>
            <option value="full_time">Full-time</option>
            <option value="contract">Contract</option>
            <option value="intern">Internship</option>
          </select>
        </label>
        <button type="submit" className={w.btnInk}>
          <SearchIcon width={15} height={15} />
          Search
        </button>
      </form>

      <section className={w.kpiGrid} aria-label="Job search metrics">
        <div className={w.kpiCard}>
          <span className={w.kpiLabel}>Active applications</span>
          <strong className={w.kpiVal}>{data.applications.length}</strong>
          <span className={w.kpiSub}>{data.applications.filter((a) => a.status === 'reviewing').length} currently in review</span>
        </div>
        <div className={w.kpiCard}>
          <span className={w.kpiLabel}>Matches above 80%</span>
          <strong className={w.kpiVal}>{highMatches}</strong>
          <span className={w.kpiSubGreen}>{recos.length} total matched roles</span>
        </div>
        <div className={w.kpiCard}>
          <span className={w.kpiLabel}>Interview stage</span>
          <strong className={w.kpiVal}>{interviewApps}</strong>
          <span className={w.kpiSub}>
            <Link to={paths.seeker.interviews} style={{ color: 'var(--ds-emerald-text)', fontWeight: 600 }}>
              Open AI practice room →
            </Link>
          </span>
        </div>
        <div className={w.kpiCard}>
          <span className={w.kpiLabel}>Pending offers</span>
          <strong className={w.kpiVal}>{pendingOffers}</strong>
          <span className={w.kpiSub}>{data.offers.length} total offers received</span>
        </div>
      </section>

      <div className={w.dashBody}>
        <aside className={w.dashSide}>
          <section className={w.card} style={{ display: 'grid', gap: 12, textAlign: 'center' }}>
            <h2 style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>Let AI match your CV</h2>
            <p style={{ margin: 0, fontSize: 12.5, color: 'var(--ds-muted)' }}>
              Upload or update a version and matches are recalculated cleanly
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
                {data.cv ? data.cv.file_name : 'No CV uploaded yet'}
              </span>
              <span style={{ fontSize: 11.5, color: 'var(--ds-muted)' }}>
                {data.cv
                  ? `v${data.cv.version} · ${data.cv.profile.skills.length} skills extracted`
                  : 'PDF up to 5 pages, 5 MB'}
              </span>
            </div>
            <Link to={paths.seeker.cv} className={w.btnInk} style={{ width: '100%' }}>
              {data.cv ? 'Analyze CV' : 'Upload CV'}
            </Link>
          </section>

          <section className={w.card}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
              <h2 style={{ margin: 0, fontSize: 15, fontWeight: 700 }}>Applications by stage</h2>
              <span style={{ fontSize: 12, color: 'var(--ds-muted)' }}>{data.applications.length} total</span>
            </div>
            <div className={w.stageList}>
              {APPLICATION_STATUSES.map((st) => {
                const count = data.applications.filter((a) => a.status === st).length;
                const pct = data.applications.length > 0 ? Math.round((count / data.applications.length) * 100) : 0;
                return (
                  <div key={st} className={w.stageRow}>
                    <div className={w.stageMeta}>
                      <span>{st === 'submitted' ? 'Submitted' : st === 'reviewing' ? 'In review' : st === 'interview' ? 'Interview' : st === 'on_hold' ? 'On hold' : st === 'passed' ? 'Passed' : 'Rejected'}</span>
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

        <section style={{ display: 'grid', gap: 14, minWidth: 0 }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
            <h2 style={{ margin: 0, fontSize: 17, fontWeight: 700 }}>
              {recos.length > 0 ? 'Recommended roles' : 'Open roles'}
            </h2>
            <div className={designStyles.segmented}>
              {(['all', 'full_time', 'contract', 'intern'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  className={designStyles.segBtn}
                  data-active={modeFilter === m}
                  onClick={() => setModeFilter(m)}
                >
                  {m === 'all' ? 'All' : employmentLabel(m)}
                </button>
              ))}
            </div>
          </div>

          {filteredRecos.length > 0 ? (
            <>
              <div className={w.roleGrid}>
                {filteredRecos.map((job, idx) => {
                  const dark = idx === 0;
                  const saved = isSaved(job.job_id);
                  const detailUrl = generatePath(paths.jobDetail, { jobId: String(job.job_id) });
                  return (
                    <article key={job.job_id} className={dark ? w.roleCardDark : w.roleCard}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                        <CompanyMonogram name={job.company_name} size={34} dark={dark} />
                        <span
                          style={{
                            padding: '4px 10px',
                            borderRadius: 999,
                            fontSize: 11.5,
                            background: dark ? '#252b2d' : '#f1f3f5',
                            color: dark ? '#d1d5db' : 'var(--ds-muted)',
                          }}
                        >
                          {job.deadline ? formatDate(job.deadline) : 'Open'}
                        </span>
                        <button
                          type="button"
                          onClick={() => toggleSave(job.job_id)}
                          aria-label={saved ? 'Remove bookmark' : 'Save job'}
                          style={{
                            width: 32,
                            height: 32,
                            borderRadius: '50%',
                            border: 'none',
                            background: dark ? '#252b2d' : '#f5f7f9',
                            color: dark ? '#ffffff' : 'var(--ds-ink)',
                            display: 'grid',
                            placeItems: 'center',
                            cursor: 'pointer',
                          }}
                        >
                          {saved ? <BookmarkFilledIcon width={14} height={14} /> : <BookmarkIcon width={14} height={14} />}
                        </button>
                      </div>

                      <div>
                        <p style={{ margin: '6px 0 4px', fontSize: 12, color: dark ? '#9ca3af' : 'var(--ds-muted)' }}>
                          {job.company_name} · <span style={{ color: dark ? '#6ee7b7' : 'var(--ds-emerald-text)' }}>Not applied</span>
                        </p>
                        <h3 style={{ margin: 0, fontSize: 16.5, fontWeight: 700, lineHeight: 1.25 }}>
                          {job.title}
                        </h3>
                        <p style={{ margin: '6px 0 0', fontSize: 12.5, color: dark ? '#9ca3af' : 'var(--ds-muted)' }}>
                          {employmentLabel(job.employment_type)} · {job.location}
                        </p>
                      </div>

                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, paddingTop: 6 }}>
                        <span style={{ fontSize: 13.5, fontWeight: 700, fontVariantNumeric: 'tabular-nums', color: dark ? '#a7f3d0' : 'var(--ds-ink)' }}>
                          ◎ {Math.floor(job.match_score)} %
                        </span>
                        <Link
                          to={detailUrl}
                          className={w.btnInk}
                          style={dark ? { background: '#ffffff', color: '#111315', height: 32, padding: '0 14px' } : { height: 32, padding: '0 14px' }}
                        >
                          Details
                        </Link>
                      </div>
                    </article>
                  );
                })}
              </div>
              {data.recos?.notice && <AiNotice notice={data.recos.notice} />}
            </>
          ) : (
            <div className={w.roleGrid}>
              {fallbackJobs.map((job, idx) => {
                const dark = idx === 0;
                const applied = appliedIds.has(job.id);
                const saved = isSaved(job.id);
                const detailUrl = generatePath(paths.jobDetail, { jobId: String(job.id) });
                return (
                  <article key={job.id} className={dark ? w.roleCardDark : w.roleCard}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                      <CompanyMonogram name={job.company_name} size={34} dark={dark} />
                      <button
                        type="button"
                        onClick={() => toggleSave(job.id)}
                        aria-label={saved ? 'Remove bookmark' : 'Save job'}
                        style={{
                          width: 32,
                          height: 32,
                          borderRadius: '50%',
                          border: 'none',
                          background: dark ? '#252b2d' : '#f5f7f9',
                          color: dark ? '#ffffff' : 'var(--ds-ink)',
                          display: 'grid',
                          placeItems: 'center',
                          cursor: 'pointer',
                        }}
                      >
                        {saved ? <BookmarkFilledIcon width={14} height={14} /> : <BookmarkIcon width={14} height={14} />}
                      </button>
                    </div>
                    <div>
                      <p style={{ margin: '6px 0 4px', fontSize: 12, color: dark ? '#9ca3af' : 'var(--ds-muted)' }}>
                        {job.company_name} · {applied ? 'Applied' : 'Not applied'}
                      </p>
                      <h3 style={{ margin: 0, fontSize: 16.5, fontWeight: 700, lineHeight: 1.25 }}>{job.title}</h3>
                      <p style={{ margin: '6px 0 0', fontSize: 12.5, color: dark ? '#9ca3af' : 'var(--ds-muted)' }}>
                        {employmentLabel(job.employment_type)} · {job.location}
                      </p>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingTop: 6 }}>
                      <span style={{ fontSize: 12.5, color: dark ? '#9ca3af' : 'var(--ds-muted)' }}>
                        {job.criteria_count} criteria
                      </span>
                      <Link
                        to={detailUrl}
                        className={w.btnInk}
                        style={dark ? { background: '#ffffff', color: '#111315', height: 32, padding: '0 14px' } : { height: 32, padding: '0 14px' }}
                      >
                        Details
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
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
            <div>
              <h2 style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>Applications &amp; activity</h2>
              <p style={{ margin: '3px 0 0', fontSize: 12.5, color: 'var(--ds-muted)' }}>
                {data.applications.length} applications tracked · {recos.length} scored recommendations
              </p>
            </div>
            <Link to={paths.seeker.jobs} className={w.btnOutline} style={{ height: 32, padding: '0 12px', fontSize: 12.5 }}>
              View matches
            </Link>
          </div>
          {weeklyTrend.length > 0 ? (
            <svg viewBox="0 0 600 150" width="100%" height="150" aria-label="Application activity trend">
              <defs>
                <linearGradient id="seekerChartFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#19c38d" stopOpacity="0.22" />
                  <stop offset="100%" stopColor="#19c38d" stopOpacity="0" />
                </linearGradient>
              </defs>
              {[30, 70, 110].map((y) => (
                <line key={y} x1="20" y1={y} x2="580" y2={y} stroke="#eff2f5" strokeWidth="1" />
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
                    <path d={lineD} fill="none" stroke="#19c38d" strokeWidth="2.5" strokeLinecap="round" />
                    {pts.map(([x, y], idx) => (
                      <g key={weeklyTrend[idx][0]}>
                        <circle cx={x} cy={y} r="4.5" fill="#ffffff" stroke="#19c38d" strokeWidth="2.2" />
                        <text x={x} y="140" textAnchor="middle" fontSize="11" fill="#666d76">
                          {weeklyTrend[idx][0]}
                        </text>
                      </g>
                    ))}
                  </>
                );
              })()}
            </svg>
          ) : (
            <p style={{ margin: '18px 0', fontSize: 13, color: 'var(--ds-muted)' }}>
              Apply to an open role or confirm your CV to see your application activity over time.
            </p>
          )}
        </section>

        <section className={w.card} style={{ display: 'grid', gap: 12, alignContent: 'start' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <h2 style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>Recent activity</h2>
            <Link to={paths.seeker.applications} style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--ds-blue-text)', textDecoration: 'none' }}>
              View all
            </Link>
          </div>
          {data.applications.length === 0 && data.offers.length === 0 ? (
            <p style={{ margin: 0, fontSize: 13, color: 'var(--ds-muted)' }}>No applications or offers yet.</p>
          ) : (
            <ul style={{ margin: 0, padding: 0, listStyle: 'none', display: 'grid', gap: 12 }}>
              {data.offers.slice(0, 2).map((o) => (
                <li key={`offer-${o.offer_id}`} style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
                  <span style={{ width: 7, height: 7, borderRadius: '50%', background: '#19c38d', marginTop: 6, flex: 'none' }} />
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 13, fontWeight: 600 }}>
                      Offer from {o.company_name}{o.job ? ` · ${o.job.title}` : ''}
                    </div>
                    <div style={{ fontSize: 11.5, color: 'var(--ds-muted)' }}>{formatDate(o.created_at)}</div>
                  </div>
                </li>
              ))}
              {data.applications.slice(0, 4).map((a) => (
                <li key={a.id} style={{ display: 'flex', gap: 10, alignItems: 'flex-start', justifyContent: 'space-between' }}>
                  <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start', minWidth: 0 }}>
                    <span style={{ width: 7, height: 7, borderRadius: '50%', background: '#2563eb', marginTop: 6, flex: 'none' }} />
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: 13, fontWeight: 500 }}>
                        {a.company_name} · {a.job_title}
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
