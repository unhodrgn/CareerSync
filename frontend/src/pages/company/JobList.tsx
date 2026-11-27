import { useEffect, useState } from 'react';
import { generatePath, Link } from 'react-router';
import { api } from '@/api/client';
import { useApi } from '@/api/useApi';
import { AiMark } from '@/components/common/Ai';
import { CompanyMonogram, InitialsAvatar, ScoreRing, StatusPill, type PillTone } from '@/components/common/DesignBlocks';
import { deadlineLabel, experienceLabel, formatDate } from '@/components/common/format';
import { ArrowRightIcon, CalendarIcon, ClockIcon, MapPinIcon, PlusIcon, TrendingUpIcon, UsersIcon } from '@/components/common/icons';
import { employmentLabel } from '@/components/common/Labels';
import { ErrorPanel, Loading } from '@/components/common/States';
import { paths } from '@/routes/paths';
import w from '@/styles/workspace.module.css';
import type { ApplicantList, ApplicantRow, ApplicationStatus } from '@/types/application';
import type { JobListItem } from '@/types/job';

interface DashboardData {
  jobs: JobListItem[];
  lists: { job: JobListItem; data: ApplicantList }[];
}

async function loadRecruiterOverview(): Promise<DashboardData> {
  const jobs = await api.myJobs();
  const active = jobs.filter((j) => j.status === 'published' || j.status === 'closed').slice(0, 12);
  const settled = await Promise.all(
    active.map(async (job) => {
      try {
        return { job, data: await api.applicants(job.id) };
      } catch {
        return null;
      }
    }),
  );
  return { jobs, lists: settled.filter((x): x is { job: JobListItem; data: ApplicantList } => x !== null) };
}

const JOB_TONE: Record<JobListItem['status'], PillTone> = {
  published: 'emerald',
  draft: 'amber',
  closed: 'neutral',
};

const APP_TONE: Record<ApplicationStatus, PillTone> = {
  submitted: 'blue',
  reviewing: 'amber',
  interview: 'emerald',
  on_hold: 'neutral',
  passed: 'emerald',
  rejected: 'red',
};

/**
 * Recruiter Dashboard matching ui-design/Recruiter · Dashboard.png.
 * Aggregates real metrics strictly from api.myJobs() and api.applicants().
 */
export default function JobList() {
  const { state, reload } = useApi(loadRecruiterOverview, []);
  const [statusFilter, setStatusFilter] = useState<'all' | 'published' | 'draft' | 'closed'>('all');

  if (state.status === 'loading') {
    return (
      <div className={w.page}>
        <Loading rows={6} />
      </div>
    );
  }

  if (state.status === 'error') {
    return (
      <div className={w.page}>
        <ErrorPanel error={state.error} onRetry={reload} />
      </div>
    );
  }

  const { jobs, lists } = state.data;
  const allApplicants: { job: JobListItem; row: ApplicantRow }[] = [];
  for (const l of lists) {
    for (const r of l.data.items) allApplicants.push({ job: l.job, row: r });
  }

  const publishedJobs = jobs.filter((j) => j.status === 'published');
  const draftJobs = jobs.filter((j) => j.status === 'draft');
  const strongFits = allApplicants.filter((a) => a.row.fit !== null && a.row.fit >= 70).length;
  const pendingEvals = allApplicants.filter((a) => a.row.evaluation_status === 'pending').length;

  const filteredJobs = statusFilter === 'all' ? jobs : jobs.filter((j) => j.status === statusFilter);
  const featuredJob = filteredJobs.find((j) => j.status === 'published') ?? filteredJobs[0];
  const restJobs = filteredJobs.filter((j) => j.id !== featuredJob?.id);

  // Real stage breakdown
  const stageCounts = {
    submitted: allApplicants.filter((x) => x.row.status === 'submitted').length,
    reviewing: allApplicants.filter((x) => x.row.status === 'reviewing').length,
    interview: allApplicants.filter((x) => x.row.status === 'interview').length,
    passed: allApplicants.filter((x) => x.row.status === 'passed').length,
  };
  const stageTotal = Math.max(1, allApplicants.length);

  // Recent activity sorted by applied_at desc
  const recent = [...allApplicants]
    .sort((a, b) => new Date(b.row.applied_at).getTime() - new Date(a.row.applied_at).getTime())
    .slice(0, 6);

  return (
    <div className={w.page}>
      <div className={w.head}>
        <div>
          <h1 className={w.title}>Hiring overview</h1>
          <p className={w.subtitle}>Live pipeline across open roles, AI screening scores, and verification readiness.</p>
        </div>
        <div className={w.headActions}>
          <Link to={paths.company.candidatesList} className={w.btnOutline}>
            <UsersIcon width={15} height={15} />
            View candidates
          </Link>
          <Link to={paths.company.jobNew} className={w.btnInk}>
            <PlusIcon width={15} height={15} />
            Create new job
          </Link>
        </div>
      </div>

      {/* 4 KPI cards */}
      <div className={w.kpiGrid}>
        <div className={w.kpiCard}>
          <span className={w.kpiLabel}>Open roles</span>
          <span className={w.kpiVal}>{publishedJobs.length}</span>
          <span className={w.kpiSub}>
            {draftJobs.length > 0 ? `${draftJobs.length} draft in progress` : `${jobs.length} total postings`}
          </span>
        </div>
        <div className={w.kpiCard}>
          <span className={w.kpiLabel}>Total applicants</span>
          <span className={w.kpiVal}>{allApplicants.length}</span>
          <span className={w.kpiSub}>Across {lists.length} active role pipelines</span>
        </div>
        <div className={w.kpiCard}>
          <span className={w.kpiLabel}>Strong AI fits (70+)</span>
          <span className={w.kpiVal} style={{ color: 'var(--ds-emerald-text)' }}>{strongFits}</span>
          <span className={w.kpiSub}>Evaluated with CV evidence</span>
        </div>
        <div className={w.kpiCard}>
          <span className={w.kpiLabel}>Pending evaluations</span>
          <span className={w.kpiVal}>{pendingEvals}</span>
          <span className={w.kpiSub}>{pendingEvals === 0 ? 'All applicants scored' : 'Queued for AI scoring'}</span>
        </div>
      </div>

      {/* Turn a JD into criteria + Pipeline by stage */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 18 }}>
        <section
          className={w.card}
          style={{
            background: 'linear-gradient(135deg, #f3faf7 0%, #e7f6f0 100%)',
            borderColor: '#cde8dd',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            gap: 14,
          }}
        >
          <div style={{ display: 'grid', gap: 8 }}>
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 12.5, fontWeight: 700, color: '#093126' }}>
              <AiMark size="sm" /> Criteria studio
            </div>
            <h2 style={{ margin: 0, fontSize: 20, fontWeight: 700, letterSpacing: '-0.02em' }}>Turn a JD into weighted criteria</h2>
            <p style={{ margin: 0, fontSize: 13.5, color: 'var(--ds-ink-2)', lineHeight: 1.55 }}>
              Upload a job poster or draft from scratch. CareerSync suggests weighted criteria summing to 100% and checks legal hiring guardrails automatically.
            </p>
          </div>
          <div className={w.headActions}>
            <Link to={paths.company.criteria} className={w.btnEmerald}>
              Open Criteria studio
            </Link>
            <Link to={paths.company.jobNew} className={w.btnOutline}>
              New job draft
            </Link>
          </div>
        </section>

        <section className={w.card} style={{ display: 'grid', gap: 14 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <h2 style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>Pipeline by stage</h2>
            <Link to={paths.company.candidatesList} style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--ds-blue-text)', textDecoration: 'none' }}>
              Review applicants
            </Link>
          </div>
          <div style={{ display: 'grid', gap: 10 }}>
            {[
              { label: 'Submitted', count: stageCounts.submitted, color: '#2563eb' },
              { label: 'Reviewing', count: stageCounts.reviewing, color: '#d97706' },
              { label: 'Interview', count: stageCounts.interview, color: '#19c38d' },
              { label: 'Passed', count: stageCounts.passed, color: '#093126' },
            ].map((row) => (
              <div key={row.label} style={{ display: 'grid', gridTemplateColumns: '88px minmax(0, 1fr) 36px', gap: 10, alignItems: 'center', fontSize: 13 }}>
                <span style={{ color: 'var(--ds-ink-2)', fontWeight: 500 }}>{row.label}</span>
                <div style={{ height: 8, borderRadius: 999, background: '#eef2f5', overflow: 'hidden' }}>
                  <div style={{ width: `${Math.round((row.count / stageTotal) * 100)}%`, height: '100%', background: row.color, borderRadius: 999 }} />
                </div>
                <strong style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{row.count}</strong>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* Open roles section */}
      <section style={{ display: 'grid', gap: 14 }}>
        <div className={w.head}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <h2 style={{ margin: 0, fontSize: 18, fontWeight: 700 }}>Open & draft roles</h2>
            <span className={w.pillMetaGray}>{filteredJobs.length}</span>
          </div>
          <div className={w.chipRow}>
            {(['all', 'published', 'draft', 'closed'] as const).map((st) => (
              <button
                key={st}
                type="button"
                className={statusFilter === st ? w.btnInk : w.btnOutline}
                style={{ height: 30, padding: '0 12px', fontSize: 12.5 }}
                onClick={() => setStatusFilter(st)}
              >
                {st === 'all' ? 'All' : st.charAt(0).toUpperCase() + st.slice(1)}
              </button>
            ))}
          </div>
        </div>

        {filteredJobs.length === 0 ? (
          <div className={w.card} style={{ textAlign: 'center', padding: '40px 24px', display: 'grid', gap: 12, justifyItems: 'center' }}>
            <strong style={{ fontSize: 16 }}>No roles in this view yet</strong>
            <p style={{ margin: 0, fontSize: 13.5, color: 'var(--ds-muted)' }}>Create a job draft and configure its AI screening criteria to start evaluating candidates.</p>
            <Link to={paths.company.jobNew} className={w.btnInk}>
              <PlusIcon width={15} height={15} /> Create new job
            </Link>
          </div>
        ) : (
          <div className={w.roleGrid}>
            {featuredJob && <RoleCard job={featuredJob} featured lists={lists} />}
            {restJobs.map((job) => (
              <RoleCard key={job.id} job={job} lists={lists} />
            ))}
          </div>
        )}
      </section>

      {/* Applications trend SVG + Recent activity */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 18 }}>
        <ApplicationsChart applicants={allApplicants} />

        <section className={w.card} style={{ display: 'grid', gap: 12, alignContent: 'start' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <h2 style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>Recent activity</h2>
            <Link to={paths.company.candidates} style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--ds-blue-text)', textDecoration: 'none' }}>
              AI rankings
            </Link>
          </div>
          {recent.length === 0 ? (
            <p style={{ margin: 0, fontSize: 13, color: 'var(--ds-muted)' }}>No candidate applications received yet.</p>
          ) : (
            <ul style={{ margin: 0, padding: 0, listStyle: 'none', display: 'grid', gap: 12 }}>
              {recent.map(({ job, row }) => (
                <li key={row.application_id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                    <InitialsAvatar name={row.name} size={32} />
                    <div style={{ minWidth: 0 }}>
                      <Link
                        to={`${generatePath(paths.company.applicants, { jobId: String(job.id) })}?selected=${row.application_id}`}
                        style={{ fontSize: 13.5, fontWeight: 600, color: 'var(--ds-ink)', textDecoration: 'none' }}
                      >
                        {row.name}
                      </Link>
                      <div style={{ fontSize: 12, color: 'var(--ds-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        Applied to {job.title} · {formatDate(row.applied_at)}
                      </div>
                    </div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flex: 'none' }}>
                    <StatusPill tone={APP_TONE[row.status]}>{row.status.replace('_', ' ')}</StatusPill>
                    {row.fit !== null && <ScoreRing score={row.fit} size={34} stroke={3} colorMode="emerald" />}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}

function RoleCard({ job, featured = false, lists }: { job: JobListItem; featured?: boolean; lists: { job: JobListItem; data: ApplicantList }[] }) {
  const applicantList = lists.find((x) => x.job.id === job.id)?.data;
  const count = applicantList?.items.length ?? 0;
  const applicantsUrl = generatePath(paths.company.applicants, { jobId: String(job.id) });
  const editUrl = generatePath(paths.company.jobEdit, { jobId: String(job.id) });

  return (
    <article className={featured ? w.roleCardDark : w.roleCard} style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 14 }}>
      <div style={{ display: 'grid', gap: 10 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
          <CompanyMonogram name={job.company_name} size={38} />
          <StatusPill tone={JOB_TONE[job.status]}>{job.status}</StatusPill>
        </div>
        <div>
          <h3 style={{ margin: 0, fontSize: 16.5, fontWeight: 700, color: featured ? '#ffffff' : 'var(--ds-ink)' }}>
            {job.title}
          </h3>
          <p style={{ margin: '4px 0 0', fontSize: 12.5, color: featured ? '#9fb3ac' : 'var(--ds-muted)' }}>
            {job.criteria_count} weighted criteria · {deadlineLabel(job)}
          </p>
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px 12px', fontSize: 12.5, color: featured ? '#c9dbd4' : 'var(--ds-ink-2)' }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
            <MapPinIcon width={13} height={13} /> {job.location || 'Remote'}
          </span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
            <ClockIcon width={13} height={13} /> {employmentLabel(job.employment_type)}
          </span>
          <span>{experienceLabel(job.min_experience_years)}</span>
        </div>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, paddingTop: 10, borderTop: featured ? '1px solid rgba(255,255,255,0.1)' : '1px solid var(--ds-line)' }}>
        <span style={{ fontSize: 12.5, fontWeight: 600, color: featured ? '#d4efe5' : 'var(--ds-ink-2)' }}>
          {job.status === 'draft' ? 'Draft — not published' : `${count} applicant${count === 1 ? '' : 's'}`}
        </span>
        <div style={{ display: 'flex', gap: 6 }}>
          <Link
            to={editUrl}
            className={featured ? w.btnOutline : w.btnOutline}
            style={{
              height: 30,
              padding: '0 10px',
              fontSize: 12,
              background: featured ? 'rgba(255,255,255,0.08)' : '#ffffff',
              color: featured ? '#ffffff' : 'var(--ds-ink)',
              borderColor: featured ? 'rgba(255,255,255,0.16)' : 'var(--ds-line-strong)',
            }}
          >
            {job.status === 'draft' ? 'Edit draft' : 'Criteria'}
          </Link>
          {job.status !== 'draft' && (
            <Link to={applicantsUrl} className={w.btnEmerald} style={{ height: 30, padding: '0 12px', fontSize: 12 }}>
              Applicants <ArrowRightIcon width={13} height={13} />
            </Link>
          )}
        </div>
      </div>
    </article>
  );
}

function ApplicationsChart({ applicants }: { applicants: { job: JobListItem; row: ApplicantRow }[] }) {
  const [buckets, setBuckets] = useState<{ label: string; count: number }[]>([]);

  useEffect(() => {
    // Group real applied_at into the last 6 weekly buckets (no synthetic counts)
    const now = new Date();
    const weeks: { start: number; label: string; count: number }[] = [];
    for (let i = 5; i >= 0; i--) {
      const startDate = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i * 7 - 6);
      const label = startDate.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
      weeks.push({ start: startDate.getTime(), label, count: 0 });
    }
    for (const { row } of applicants) {
      const ts = new Date(row.applied_at).getTime();
      if (Number.isNaN(ts)) continue;
      for (let i = weeks.length - 1; i >= 0; i--) {
        if (ts >= weeks[i].start) {
          weeks[i].count += 1;
          break;
        }
      }
    }
    setBuckets(weeks.map(({ label, count }) => ({ label, count })));
  }, [applicants]);

  const maxCount = Math.max(4, ...buckets.map((b) => b.count));
  const width = 440;
  const height = 130;
  const padX = 24;
  const padY = 16;
  const stepX = buckets.length > 1 ? (width - padX * 2) / (buckets.length - 1) : 0;

  const points = buckets.map((b, i) => {
    const x = padX + i * stepX;
    const y = height - padY - (b.count / maxCount) * (height - padY * 2);
    return { x, y, ...b };
  });
  const polyline = points.map((p) => `${p.x},${p.y}`).join(' ');
  const area = points.length > 0 ? `M ${points[0].x},${height - padY} L ${points.map((p) => `${p.x},${p.y}`).join(' L ')} L ${points[points.length - 1].x},${height - padY} Z` : '';

  return (
    <section className={w.card} style={{ display: 'grid', gap: 12, alignContent: 'start' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <TrendingUpIcon width={16} height={16} />
          <h2 style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>Applications per week</h2>
        </div>
        <span style={{ fontSize: 12, color: 'var(--ds-muted)', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
          <CalendarIcon width={13} height={13} /> Last 6 weeks
        </span>
      </div>

      <svg viewBox={`0 0 ${width} ${height}`} style={{ width: '100%', height: 150, overflow: 'visible' }} role="img" aria-label="Applications per week chart">
        <defs>
          <linearGradient id="m6AppsGrad" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor="#19c38d" stopOpacity="0.28" />
            <stop offset="100%" stopColor="#19c38d" stopOpacity="0.02" />
          </linearGradient>
        </defs>
        {[0, 0.5, 1].map((ratio) => {
          const y = height - padY - ratio * (height - padY * 2);
          return <line key={ratio} x1={padX} y1={y} x2={width - padX} y2={y} stroke="#eef1f4" strokeWidth="1" />;
        })}
        {area && <path d={area} fill="url(#m6AppsGrad)" />}
        {polyline && <polyline fill="none" stroke="#19c38d" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" points={polyline} />}
        {points.map((p) => (
          <g key={p.label}>
            <circle cx={p.x} cy={p.y} r="4" fill="#093126" stroke="#ffffff" strokeWidth="1.5" />
            <text x={p.x} y={height} textAnchor="middle" fontSize="10" fill="#6b7280">
              {p.label}
            </text>
          </g>
        ))}
      </svg>
    </section>
  );
}
