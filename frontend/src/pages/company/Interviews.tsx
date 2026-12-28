import { useEffect, useMemo, useState } from 'react';
import { generatePath, Link } from 'react-router';
import { api } from '@/api/client';
import { errorText } from '@/api/errors';
import { useApi } from '@/api/useApi';
import { AiMark } from '@/components/common/Ai';
import { AiNotice } from '@/components/common/AiNotice';
import { EvidenceQuote, InitialsAvatar, ScoreRing, StatusPill, type PillTone } from '@/components/common/DesignBlocks';
import { formatDate } from '@/components/common/format';
import { CheckIcon, ClipboardIcon, ExternalIcon, RefreshIcon, SparkleIcon } from '@/components/common/icons';
import { applicantExperience } from '@/components/common/RequiredGate';
import { Empty, ErrorPanel, InlineError, Loading } from '@/components/common/States';
import { t } from '@/i18n';
import { paths } from '@/routes/paths';
import w from '@/styles/workspace.module.css';
import type { ApplicantList, ApplicantRow, ApplicationStatus } from '@/types/application';
import type { JobListItem } from '@/types/job';
import type { VerificationOut } from '@/types/verification';

const STATUS_TONE: Record<ApplicationStatus, PillTone> = {
  submitted: 'blue',
  reviewing: 'amber',
  interview: 'emerald',
  on_hold: 'neutral',
  passed: 'emerald',
  rejected: 'red',
};

type StageFilter = 'all' | 'interview' | 'reviewing';

/**
 * Recruiter · AI Interviews (Verification & Interviews Hub).
 * Powered strictly by real backend endpoints: myJobs(), applicants(), and POST /applications/{id}/verification-questions (D89).
 */
export default function CompanyInterviews() {
  const jobs = useApi(() => api.myJobs(), [], { cacheKey: 'myJobs' });
  const activeJobs = useMemo(
    () => (jobs.state.status === 'ok' ? jobs.state.data.filter((j) => j.status === 'published' || j.status === 'closed') : []),
    [jobs.state],
  );
  const [selectedJobId, setSelectedJobId] = useState<number | null>(null);
  const [stageFilter, setStageFilter] = useState<StageFilter>('all');
  const jobId = selectedJobId ?? activeJobs[0]?.id ?? null;

  return (
    <div className={w.page}>
      {jobs.state.status === 'loading' && <Loading rows={5} />}
      {jobs.state.status === 'error' && <ErrorPanel error={jobs.state.error} onRetry={jobs.reload} />}
      {jobs.state.status === 'ok' && jobId === null && (
        <Empty
          title={t('m6.cInt.noRoleTitle')}
          body={t('m6.cInt.noRoleBody')}
          action={
            <Link to={paths.company.jobNew} className={w.btnInk}>
              {t('m6.cJobs.createJob')}
            </Link>
          }
        />
      )}
      {jobs.state.status === 'ok' && jobId !== null && (
        <RoleVerificationHub
          key={jobId}
          jobs={activeJobs}
          job={activeJobs.find((j) => j.id === jobId) ?? activeJobs[0]}
          stageFilter={stageFilter}
          onStageFilterChange={setStageFilter}
          onJobChange={(nextId) => {
            setSelectedJobId(nextId);
            setStageFilter('all');
          }}
        />
      )}
    </div>
  );
}

function RoleVerificationHub({
  jobs,
  job,
  stageFilter,
  onStageFilterChange,
  onJobChange,
}: {
  jobs: JobListItem[];
  job: JobListItem;
  stageFilter: StageFilter;
  onStageFilterChange: (next: StageFilter) => void;
  onJobChange: (jobId: number) => void;
}) {
  const list = useApi(() => api.applicants(job.id), [job.id]);
  const [selectedAppId, setSelectedAppId] = useState<number | null>(null);
  const [cache, setCache] = useState<Record<number, VerificationOut>>({});
  const [busyId, setBusyId] = useState<number | null>(null);
  const [copiedId, setCopiedId] = useState<number | null>(null);
  const [error, setError] = useState<unknown>(null);

  const items = useMemo(() => (list.state.status === 'ok' ? list.state.data.items : []), [list.state]);
  const interviewCount = items.filter((r) => r.status === 'interview').length;
  const reviewingCount = items.filter((r) => r.status === 'reviewing').length;

  const filteredItems = useMemo(() => {
    if (stageFilter === 'all') return items;
    return items.filter((r) => r.status === stageFilter);
  }, [items, stageFilter]);

  const current: ApplicantRow | null = filteredItems.find((r) => r.application_id === selectedAppId) ?? filteredItems[0] ?? null;

  useEffect(() => {
    setSelectedAppId(null);
    setError(null);
  }, [job.id]);

  const generate = async (applicationId: number) => {
    setBusyId(applicationId);
    setError(null);
    try {
      const res = await api.verificationQuestions(applicationId);
      setCache((prev) => ({ ...prev, [applicationId]: res }));
    } catch (e) {
      setError(e);
    } finally {
      setBusyId(null);
    }
  };

  const copyAllQuestions = async (applicationId: number, candidateName: string, ver: VerificationOut) => {
    const lines = [
      `${candidateName} — ${job.title}`,
      '',
      ...ver.questions.flatMap((q, idx) => [
        `Q${idx + 1}. [${q.criterion_name}] ${q.question}`,
        q.cv_quote ? `  CV quote: "${q.cv_quote}"` : '',
        ...(q.check_points.length > 0 ? ['  What to listen for:', ...q.check_points.map((pt) => `  - ${pt}`)] : []),
        '',
      ]),
    ].filter((line, i, arr) => !(line === '' && arr[i - 1] === ''));
    try {
      await navigator.clipboard.writeText(lines.join('\n').trim());
      setCopiedId(applicationId);
      window.setTimeout(() => setCopiedId((prev) => (prev === applicationId ? null : prev)), 1800);
    } catch {
      // Clipboard unavailable
    }
  };

  const toolbar = (
    <div className={w.rowBetween} style={{ gap: 12 }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10 }}>
        <select
          className={w.jobSelect}
          aria-label={t('m6.cInt.selectRole')}
          value={job.id}
          onChange={(e) => onJobChange(Number(e.target.value))}
        >
          {jobs.map((j) => (
            <option key={j.id} value={j.id}>
              {j.title}
            </option>
          ))}
        </select>

        {list.state.status === 'ok' && items.length > 0 && (
          <div className={w.chipRow} role="group" aria-label={t('m6.cInt.applicantsCount', { n: items.length })}>
            <button type="button" className={w.filterPill} data-active={stageFilter === 'all'} onClick={() => onStageFilterChange('all')}>
              {t('m6.cInt.filterAll', { n: items.length })}
            </button>
            <button
              type="button"
              className={w.filterPill}
              data-active={stageFilter === 'interview'}
              onClick={() => onStageFilterChange('interview')}
            >
              {t('m6.cInt.filterInterview', { n: interviewCount })}
            </button>
            <button
              type="button"
              className={w.filterPill}
              data-active={stageFilter === 'reviewing'}
              onClick={() => onStageFilterChange('reviewing')}
            >
              {t('m6.cInt.filterReviewing', { n: reviewingCount })}
            </button>
          </div>
        )}
      </div>

      <Link to={paths.company.candidatesList} className={`${w.btnOutline} ${w.btnSm}`}>
        {t('m6.talentPool.openApplicants')}
      </Link>
    </div>
  );

  if (list.state.status === 'loading') {
    return (
      <div className={w.stackMd}>
        {toolbar}
        <Loading rows={6} />
      </div>
    );
  }
  if (list.state.status === 'error') {
    return (
      <div className={w.stackMd}>
        {toolbar}
        <ErrorPanel error={list.state.error} onRetry={list.reload} />
      </div>
    );
  }

  const data: ApplicantList = list.state.data;
  if (items.length === 0) {
    return (
      <div className={w.stackMd}>
        {toolbar}
        <Empty
          title={t('m6.cInt.noApplicantsTitle')}
          body={t('m6.cInt.noApplicantsBody')}
          action={
            <Link to={paths.company.jobs} className={w.btnOutline}>
              {t('m6.cInt.backOverview')}
            </Link>
          }
        />
      </div>
    );
  }

  const verification = current ? (cache[current.application_id] ?? null) : null;

  return (
    <div className={w.stackMd}>
      {toolbar}

      <div className={w.hubGrid}>
        {/* Sticky Candidate Selector Rail */}
        <aside className={w.card} style={{ padding: 14, display: 'grid', gap: 10, position: 'sticky', top: 16 }}>
          <div className={w.rowBetween}>
            <strong style={{ fontSize: 13.5 }}>{t('m6.cInt.applicantsCount', { n: filteredItems.length })}</strong>
            <span className={w.pillMetaGray}>{t('m6.apl.criteriaCount', { n: data.criteria.length })}</span>
          </div>
          {filteredItems.length === 0 ? (
            <p style={{ margin: '8px 2px', fontSize: 'var(--ds-text-body)', color: 'var(--ds-muted)' }}>
              {t('m6.cInt.noFilteredApplicants')}
            </p>
          ) : (
            <div className={w.stackSm}>
              {filteredItems.map((row) => {
                const active = current?.application_id === row.application_id;
                return (
                  <button
                    key={row.application_id}
                    type="button"
                    className={w.candidateOption}
                    data-active={active ? 'true' : undefined}
                    onClick={() => (setSelectedAppId(row.application_id), setError(null))}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                      <InitialsAvatar name={row.name} size={34} />
                      <div style={{ minWidth: 0 }}>
                        <div
                          style={{
                            fontSize: 13.5,
                            fontWeight: 600,
                            color: 'var(--ds-ink)',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {row.name}
                        </div>
                        <div style={{ fontSize: 12, color: 'var(--ds-muted)' }}>
                          {t(`appStatus.${row.status}`)} · #{row.rank ?? '—'}
                        </div>
                      </div>
                    </div>
                    {row.fit !== null && <ScoreRing score={row.fit} size={34} stroke={3} unit="" colorMode="emerald" />}
                  </button>
                );
              })}
            </div>
          )}
        </aside>

        {/* Main Verification Panel */}
        {current && (
          <div className={w.stackMd}>
            <section className={w.twoPartCard} style={{ padding: 18, gap: 16 }}>
              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                  gap: 14,
                  minWidth: 0,
                  padding: '2px 4px',
                }}
              >
                <div style={{ display: 'grid', gap: 10 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
                    <InitialsAvatar name={current.name} size={46} />
                    <div style={{ minWidth: 0 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        <h2 style={{ margin: 0, fontSize: 19, fontWeight: 700, letterSpacing: '-0.015em' }}>{current.name}</h2>
                        <StatusPill tone={STATUS_TONE[current.status]}>{t(`appStatus.${current.status}`)}</StatusPill>
                      </div>
                      <p style={{ margin: '3px 0 0', fontSize: 13, color: 'var(--ds-muted)' }}>
                        {current.email} · {t('apl.applied', { date: formatDate(current.applied_at) })}
                      </p>
                    </div>
                  </div>

                  {current.evaluation_status === 'done' && (
                    <div className={w.chipRow}>
                      <span className={w.pillMetaGray}>{applicantExperience(current.experience_months, current.required_gate)}</span>
                    </div>
                  )}
                </div>

                <div
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    alignItems: 'center',
                    gap: 8,
                    paddingTop: 12,
                    borderTop: '1px solid var(--ds-line-soft)',
                  }}
                >
                  <Link
                    to={`${generatePath(paths.company.applicants, { jobId: String(job.id) })}?selected=${current.application_id}`}
                    className={`${w.btnOutline} ${w.btnSm}`}
                  >
                    {t('m6.cInt.openFullEval')}
                    <ExternalIcon width={13} height={13} />
                  </Link>
                </div>
              </div>

              <div className={w.forestPanel} style={{ padding: '14px 12px', gap: 8 }}>
                <span style={{ fontSize: 12, color: 'var(--ds-ai-on-dark)', fontWeight: 600 }}>{t('m6.cInt.aiFitScore')}</span>
                {current.fit !== null ? (
                  <ScoreRing score={current.fit} size={64} stroke={5} unit="pts" colorMode="emerald" surface="dark" />
                ) : (
                  <span style={{ fontSize: 13, color: 'var(--ds-ai-on-dark)' }}>{t('m6.cInt.pendingEval')}</span>
                )}
                <span style={{ fontSize: 12, color: 'var(--ds-on-match-muted)' }}>
                  {t('m6.cInt.criteriaStrong', { n: current.strong_count, total: data.criteria.length })}
                </span>
              </div>
            </section>

            <section className={w.card} style={{ display: 'grid', gap: 16 }}>
              <div className={w.rowBetween} style={{ gap: 12 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
                  <AiMark />
                  <div>
                    <h3 style={{ margin: 0, fontSize: 'var(--ds-text-heading)', fontWeight: 700 }}>{t('verify.title')}</h3>
                    <p style={{ margin: '2px 0 0', fontSize: 'var(--ds-text-body)', color: 'var(--ds-muted)' }}>{t('verify.lead')}</p>
                  </div>
                </div>
                {verification && (
                  <div className={w.headActions}>
                    {verification.questions.length > 0 && (
                      <button
                        type="button"
                        className={`${w.btnOutline} ${w.btnSm}`}
                        onClick={() => void copyAllQuestions(current.application_id, current.name, verification)}
                      >
                        {copiedId === current.application_id ? (
                          <CheckIcon width={13} height={13} />
                        ) : (
                          <ClipboardIcon width={13} height={13} />
                        )}
                        {copiedId === current.application_id ? t('m6.cInt.copiedAll') : t('m6.cInt.copyAll')}
                      </button>
                    )}
                    <button
                      type="button"
                      className={`${w.btnOutline} ${w.btnSm}`}
                      disabled={busyId === current.application_id || current.evaluation_status !== 'done'}
                      onClick={() => void generate(current.application_id)}
                    >
                      <RefreshIcon width={13} height={13} />
                      {busyId === current.application_id ? t('verify.running') : t('m6.aplDetail.regenQuestions')}
                    </button>
                  </div>
                )}
              </div>

              {error != null && <InlineError>{errorText(error)}</InlineError>}

              {!verification && (
                <div
                  style={{
                    padding: '40px 16px',
                    borderRadius: 16,
                    background: 'var(--ds-sunken)',
                    display: 'grid',
                    justifyItems: 'center',
                    textAlign: 'center',
                    gap: 12,
                  }}
                >
                  <span
                    aria-hidden="true"
                    style={{
                      width: 48,
                      height: 48,
                      borderRadius: '50%',
                      background: 'var(--ds-emerald-soft)',
                      color: 'var(--ds-emerald-text)',
                      display: 'grid',
                      placeItems: 'center',
                    }}
                  >
                    <SparkleIcon width={20} height={20} />
                  </span>
                  <div style={{ display: 'grid', gap: 4, maxWidth: 460 }}>
                    <strong style={{ fontSize: 'var(--ds-text-heading)', color: 'var(--ds-ink)' }}>{t('m6.cInt.emptyTitle')}</strong>
                    <p style={{ margin: 0, fontSize: 'var(--ds-text-body)', color: 'var(--ds-muted)', lineHeight: 1.55 }}>
                      {current.evaluation_status === 'done' ? t('m6.cInt.emptyBody') : t('m6.cInt.waitEval')}
                    </p>
                  </div>
                  <button
                    type="button"
                    className={w.btnInk}
                    style={{ marginTop: 4 }}
                    disabled={busyId === current.application_id || current.evaluation_status !== 'done'}
                    onClick={() => void generate(current.application_id)}
                  >
                    <SparkleIcon width={15} height={15} />
                    {busyId === current.application_id ? t('verify.running') : t('verify.run')}
                  </button>
                </div>
              )}

              {verification && (
                <div style={{ display: 'grid', gap: 12 }}>
                  {verification.limited && <p style={{ margin: 0, fontSize: 12.5, color: 'var(--ds-muted)' }}>{t('common.limited')}</p>}
                  {verification.questions.length === 0 ? (
                    <p style={{ margin: 0, fontSize: 'var(--ds-text-body)', color: 'var(--ds-muted)' }}>{t('verify.none')}</p>
                  ) : (
                    verification.questions.map((item, idx) => (
                      <article
                        key={`${item.criterion_id}-${idx}`}
                        style={{
                          padding: '16px 18px',
                          borderRadius: 16,
                          background: 'var(--ds-sunken)',
                          border: '1px solid var(--ds-line-soft)',
                          display: 'grid',
                          gap: 10,
                        }}
                      >
                        <div className={w.rowBetween} style={{ gap: 10 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                            <span
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                height: 22,
                                padding: '0 8px',
                                borderRadius: 999,
                                background: 'var(--ds-ink)',
                                color: 'var(--ds-surface)',
                                fontSize: 12,
                                fontWeight: 700,
                                flex: 'none',
                              }}
                            >
                              Q{idx + 1}
                            </span>
                            <strong style={{ fontSize: 14, color: 'var(--ds-ink)' }}>{item.criterion_name}</strong>
                          </div>
                          <StatusPill tone="amber">{t('m6.cInt.cvQuoteCheck')}</StatusPill>
                        </div>

                        <p style={{ margin: 0, fontSize: 'var(--ds-text-body)', fontWeight: 600, color: 'var(--ds-ink)', lineHeight: 1.5 }}>
                          {item.question}
                        </p>

                        <EvidenceQuote quote={item.cv_quote} source={item.reason} />

                        {item.check_points.length > 0 && (
                          <div style={{ paddingTop: 6, borderTop: '1px solid var(--ds-line-soft)' }}>
                            <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--ds-muted)', marginBottom: 4 }}>
                              {t('m6.cInt.listenFor')}
                            </div>
                            <ul
                              style={{
                                margin: 0,
                                paddingLeft: 18,
                                fontSize: 'var(--ds-text-body)',
                                color: 'var(--ds-ink-2)',
                                display: 'grid',
                                gap: 4,
                                lineHeight: 1.5,
                              }}
                            >
                              {item.check_points.map((pt) => (
                                <li key={pt}>{pt}</li>
                              ))}
                            </ul>
                          </div>
                        )}
                      </article>
                    ))
                  )}
                  <footer className={w.dashFootnote}>
                    <AiNotice notice={verification.notice} method={verification.method} />
                  </footer>
                </div>
              )}
            </section>
          </div>
        )}
      </div>
    </div>
  );
}
