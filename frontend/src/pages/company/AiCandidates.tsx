import { useMemo, useState } from 'react';
import { generatePath, Link } from 'react-router';
import { api } from '@/api/client';
import { useApi } from '@/api/useApi';
import { AiNotice } from '@/components/common/AiNotice';
import { AiInsightsPanel, designStyles, InitialsAvatar, ScoreRing, StatusPill, type PillTone } from '@/components/common/DesignBlocks';
import { formatDate } from '@/components/common/format';
import { applicantExperience } from '@/components/common/RequiredGate';
import { Empty, ErrorPanel, Loading } from '@/components/common/States';
import { paths } from '@/routes/paths';
import w from '@/styles/workspace.module.css';
import type { ApplicantList, ApplicantRow, ApplicationStatus } from '@/types/application';
import type { JobListItem } from '@/types/job';
import { TalentBoard } from './Talent';
import { SentOffersBoard } from './SentOffers';

type CandidatesTab = 'rankings' | 'talent' | 'offers';

interface CrossJobRow {
  job: JobListItem;
  criteria: { id: number; name: string }[];
  notice: string;
  row: ApplicantRow;
}

const APP_TONE: Record<ApplicationStatus, PillTone> = {
  submitted: 'blue',
  reviewing: 'amber',
  interview: 'emerald',
  on_hold: 'neutral',
  passed: 'emerald',
  rejected: 'red',
};

async function loadAiCandidates(): Promise<{ jobs: JobListItem[]; lists: { job: JobListItem; list: ApplicantList }[] }> {
  const jobs = await api.myJobs();
  const published = jobs.filter((j) => j.status === 'published' || j.status === 'closed');
  const settled = await Promise.all(
    published.slice(0, 12).map(async (job) => {
      try {
        return { job, list: await api.applicants(job.id) };
      } catch {
        return null;
      }
    }),
  );
  return {
    jobs,
    lists: settled.filter((x): x is { job: JobListItem; list: ApplicantList } => x !== null),
  };
}

/**
 * Recruiter · AI Candidates matching ui-design/Recruiter · AI Candidates.png.
 * Combines cross-job evaluated rankings, Anonymous Talent Pool (D19), and Sent Offers (D20) cleanly.
 */
export default function AiCandidates() {
  const { state, reload } = useApi(loadAiCandidates, []);
  const [tab, setTab] = useState<CandidatesTab>('rankings');
  const [selectedJobId, setSelectedJobId] = useState<string>('all');
  const [talentJobId, setTalentJobId] = useState<number | null>(null);

  const publishedJobs = useMemo(
    () => (state.status === 'ok' ? state.data.jobs.filter((j) => j.status === 'published') : []),
    [state],
  );

  const ranked = useMemo<CrossJobRow[]>(() => {
    if (state.status !== 'ok') return [];
    const rows: CrossJobRow[] = [];
    for (const { job, list } of state.data.lists) {
      if (selectedJobId !== 'all' && String(job.id) !== selectedJobId) continue;
      for (const row of list.items) {
        rows.push({ job, criteria: list.criteria, notice: list.notice, row });
      }
    }
    return rows.sort((a, b) => (b.row.fit ?? -1) - (a.row.fit ?? -1));
  }, [state, selectedJobId]);

  const activeTalentJobId = talentJobId ?? publishedJobs[0]?.id ?? null;

  return (
    <div className={w.page}>
      <div className={w.head}>
        <div>
          <h1 className={w.title}>AI Candidates</h1>
          <p className={w.subtitle}>Evidence-backed candidate rankings across roles, opted-in anonymous talent, and sent offers.</p>
        </div>
        <div className={designStyles.tabs} role="tablist" aria-label="AI candidates views">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'rankings'}
            className={tab === 'rankings' ? designStyles.tabActive : designStyles.tab}
            onClick={() => setTab('rankings')}
          >
            Applied rankings
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'talent'}
            className={tab === 'talent' ? designStyles.tabActive : designStyles.tab}
            onClick={() => setTab('talent')}
          >
            Anonymous talent pool
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'offers'}
            className={tab === 'offers' ? designStyles.tabActive : designStyles.tab}
            onClick={() => setTab('offers')}
          >
            Sent offers
          </button>
        </div>
      </div>

      {state.status === 'loading' && <Loading rows={6} />}
      {state.status === 'error' && <ErrorPanel error={state.error} onRetry={reload} />}

      {state.status === 'ok' && tab === 'rankings' && (
        <div className={w.twoCol}>
          <div style={{ display: 'grid', gap: 14, alignContent: 'start' }}>
            <div className={w.filterBar} style={{ gridTemplateColumns: '1fr auto' }}>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 13, fontWeight: 600 }}>
                Role filter
                <select className={w.filterSelect} value={selectedJobId} onChange={(e) => setSelectedJobId(e.target.value)}>
                  <option value="all">All active roles ({state.data.lists.length})</option>
                  {state.data.lists.map(({ job, list }) => (
                    <option key={job.id} value={String(job.id)}>
                      {job.title} ({list.items.length})
                    </option>
                  ))}
                </select>
              </label>
              <Link to={paths.company.candidatesList} className={w.btnOutline} style={{ height: 34, padding: '0 14px', fontSize: 12.5 }}>
                Open full candidate table
              </Link>
            </div>

            {ranked[0]?.notice && <AiNotice notice={ranked[0].notice} />}

            {ranked.length === 0 ? (
              <Empty
                title="No candidates evaluated yet"
                body="Published roles will show evaluated candidate rankings here as seekers apply."
                action={<Link to={paths.company.jobs} className={w.btnInk}>Back to overview</Link>}
              />
            ) : (
              <div style={{ display: 'grid', gap: 14 }}>
                {ranked.map(({ job, criteria, row }) => {
                  const evalUrl = `${generatePath(paths.company.applicants, { jobId: String(job.id) })}?selected=${row.application_id}`;
                  return (
                    <article key={row.application_id} className={w.twoPartCard}>
                      <div className={w.cardLeft}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
                          <div style={{ display: 'flex', gap: 12, alignItems: 'center', minWidth: 0 }}>
                            <InitialsAvatar name={row.name} size={42} />
                            <div style={{ minWidth: 0 }}>
                              <div className={w.chipRow} style={{ gap: 6, marginBottom: 4 }}>
                                <StatusPill tone={APP_TONE[row.status]}>{row.status.replace('_', ' ')}</StatusPill>
                                {row.required_gate && (
                                  <StatusPill tone={row.required_gate.status === 'PASS' ? 'emerald' : row.required_gate.status === 'REVIEW' ? 'amber' : 'red'}>
                                    Gate: {row.required_gate.status}
                                  </StatusPill>
                                )}
                              </div>
                              <div style={{ fontSize: 16.5, fontWeight: 700 }}>{row.name}</div>
                              <div style={{ fontSize: 12.5, color: 'var(--ds-muted)' }}>
                                {job.title} · {applicantExperience(row.experience_months, row.required_gate)} · Applied {formatDate(row.applied_at)}
                              </div>
                            </div>
                          </div>
                        </div>

                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14, paddingTop: 4 }}>
                          {row.scores.slice(0, 3).map((cr) => (
                            <div key={cr.criterion_id} style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
                              <ScoreRing score={cr.score} size={34} stroke={3} colorMode="emerald" />
                              <span style={{ fontSize: 12.5, fontWeight: 500 }}>
                                {criteria.find((c) => c.id === cr.criterion_id)?.name ?? 'Criterion'}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>

                      <div className={w.forestPanel} style={{ justifyContent: 'space-between' }}>
                        <div style={{ display: 'grid', gap: 6, justifyItems: 'start' }}>
                          <span style={{ fontSize: 11.5, color: '#9ed2be', fontWeight: 600 }}>AI Fit Score</span>
                          {row.fit !== null ? (
                            <ScoreRing score={row.fit} size={62} stroke={5} colorMode="emerald" surface="dark" />
                          ) : (
                            <span style={{ fontSize: 13, color: '#d4efe5' }}>Scoring pending</span>
                          )}
                          <span style={{ fontSize: 12, color: '#c8e4d8' }}>
                            {row.strong_count}/{criteria.length} strong criteria
                          </span>
                        </div>
                        <Link to={evalUrl} className={w.btnEmerald} style={{ width: '100%' }}>
                          Inspect evaluation
                        </Link>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </div>

          <AiInsightsPanel title="AI Insights" subtitle="Screening highlights across active roles">
            <div style={{ background: '#f5f7f9', borderRadius: 12, padding: '12px 14px', fontSize: 13, lineHeight: 1.5, color: 'var(--ds-ink-2)' }}>
              Rankings combine criterion weights set in <strong>Criteria studio</strong> with CV evidence verified directly from masked seeker submissions.
            </div>
            <div style={{ display: 'grid', gap: 8 }}>
              <strong style={{ fontSize: 12.5 }}>Quick actions</strong>
              <Link to={paths.company.interviews} className={w.btnOutline} style={{ width: '100%', justifyContent: 'space-between' }}>
                Open AI interview questions
              </Link>
              <Link to={paths.company.criteria} className={w.btnOutline} style={{ width: '100%', justifyContent: 'space-between' }}>
                Adjust criteria weights
              </Link>
            </div>
          </AiInsightsPanel>
        </div>
      )}

      {state.status === 'ok' && tab === 'talent' && (
        <div style={{ display: 'grid', gap: 16 }}>
          {publishedJobs.length === 0 ? (
            <Empty
              title="No published role yet"
              body="Publish at least one role to browse anonymous opted-in seekers matched against your criteria."
              action={<Link to={paths.company.jobNew} className={w.btnInk}>Create new job</Link>}
            />
          ) : (
            <>
              <div className={w.filterBar} style={{ gridTemplateColumns: '1fr auto' }}>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 13, fontWeight: 600 }}>
                  Match talent against role
                  <select
                    className={w.filterSelect}
                    value={activeTalentJobId ?? ''}
                    onChange={(e) => setTalentJobId(Number(e.target.value))}
                  >
                    {publishedJobs.map((j) => (
                      <option key={j.id} value={j.id}>
                        {j.title}
                      </option>
                    ))}
                  </select>
                </label>
                <span style={{ fontSize: 12.5, color: 'var(--ds-muted)' }}>
                  Identities stay anonymous until a candidate accepts your offer.
                </span>
              </div>
              {activeTalentJobId !== null && <TalentBoard key={activeTalentJobId} jobId={activeTalentJobId} />}
            </>
          )}
        </div>
      )}

      {state.status === 'ok' && tab === 'offers' && <SentOffersBoard />}
    </div>
  );
}
