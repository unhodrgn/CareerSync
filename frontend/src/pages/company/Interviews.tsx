import { useEffect, useMemo, useState } from 'react';
import { generatePath, Link } from 'react-router';
import { api } from '@/api/client';
import { errorText } from '@/api/errors';
import { useApi } from '@/api/useApi';
import { AiMark } from '@/components/common/Ai';
import { AiNotice } from '@/components/common/AiNotice';
import { EvidenceQuote, InitialsAvatar, ScoreRing, StatusPill, type PillTone } from '@/components/common/DesignBlocks';
import { formatDate } from '@/components/common/format';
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

/**
 * Recruiter · AI Interviews (Verification & Interviews Hub) matching ui-design/Recruiter · AI Interviews.png.
 * Powered strictly by real backend endpoints: myJobs(), applicants(), and POST /applications/{id}/verification-questions (D89).
 */
export default function CompanyInterviews() {
  const jobs = useApi(() => api.myJobs(), []);
  const activeJobs = useMemo(
    () => (jobs.state.status === 'ok' ? jobs.state.data.filter((j) => j.status === 'published' || j.status === 'closed') : []),
    [jobs.state],
  );
  const [selectedJobId, setSelectedJobId] = useState<number | null>(null);
  const jobId = selectedJobId ?? activeJobs[0]?.id ?? null;

  return (
    <div className={w.page}>
      {activeJobs.length > 0 && (
        <div className={w.card} style={{ padding: '12px 18px' }}>
          <div className={w.rowBetween}>
            <select
              className={w.jobSelect}
              aria-label={t('m6.cInt.selectRole')}
              value={jobId ?? ''}
              onChange={(e) => setSelectedJobId(Number(e.target.value))}
            >
              {activeJobs.map((j) => (
                <option key={j.id} value={j.id}>
                  {j.title}
                </option>
              ))}
            </select>
            <Link to={paths.company.candidatesList} className={w.btnOutline}>
              {t('m6.talentPool.openApplicants')}
            </Link>
          </div>
        </div>
      )}

      {jobs.state.status === 'loading' && <Loading rows={5} />}
      {jobs.state.status === 'error' && <ErrorPanel error={jobs.state.error} onRetry={jobs.reload} />}
      {jobs.state.status === 'ok' && jobId === null && (
        <Empty
          title={t('m6.cInt.noRoleTitle')}
          body={t('m6.cInt.noRoleBody')}
          action={<Link to={paths.company.jobNew} className={w.btnInk}>{t('m6.cJobs.createJob')}</Link>}
        />
      )}
      {jobs.state.status === 'ok' && jobId !== null && (
        <RoleVerificationHub key={jobId} job={activeJobs.find((j) => j.id === jobId) ?? activeJobs[0]} />
      )}
    </div>
  );
}

function RoleVerificationHub({ job }: { job: JobListItem }) {
  const list = useApi(() => api.applicants(job.id), [job.id]);
  const [selectedAppId, setSelectedAppId] = useState<number | null>(null);
  const [cache, setCache] = useState<Record<number, VerificationOut>>({});
  const [busyId, setBusyId] = useState<number | null>(null);
  const [error, setError] = useState<unknown>(null);

  const items = list.state.status === 'ok' ? list.state.data.items : [];
  const current: ApplicantRow | null = items.find((r) => r.application_id === selectedAppId) ?? items[0] ?? null;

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

  if (list.state.status === 'loading') return <Loading rows={6} />;
  if (list.state.status === 'error') return <ErrorPanel error={list.state.error} onRetry={list.reload} />;

  const data: ApplicantList = list.state.data;
  if (items.length === 0) {
    return (
      <Empty
        title={t('m6.cInt.noApplicantsTitle')}
        body={t('m6.cInt.noApplicantsBody')}
        action={<Link to={paths.company.jobs} className={w.btnOutline}>{t('m6.cInt.backOverview')}</Link>}
      />
    );
  }

  const verification = current ? cache[current.application_id] ?? null : null;

  return (
    <div className={w.hubGrid}>
      {/* Candidate selector rail */}
      <aside className={w.card} style={{ padding: 14, display: 'grid', gap: 10 }}>
        <div className={w.rowBetween}>
          <strong style={{ fontSize: 13.5 }}>{t('m6.cInt.applicantsCount', { n: items.length })}</strong>
          <span className={w.pillMetaGray}>{t('m6.apl.criteriaCount', { n: data.criteria.length })}</span>
        </div>
        <div className={w.stackSm}>
          {items.map((row) => {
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
                    <div style={{ fontSize: 13.5, fontWeight: 600, color: 'var(--ds-ink)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {row.name}
                    </div>
                    <div style={{ fontSize: 11.5, color: 'var(--ds-muted)' }}>
                      {t(`appStatus.${row.status}`)} · #{row.rank ?? '—'}
                    </div>
                  </div>
                </div>
                {row.fit !== null && <ScoreRing score={row.fit} size={34} stroke={3} unit="" colorMode="emerald" />}
              </button>
            );
          })}
        </div>
      </aside>

      {/* Main Verification Panel */}
      {current && (
        <div className={w.stackMd}>
          <section className={w.twoPartCard}>
            <div className={w.cardLeft}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <InitialsAvatar name={current.name} size={46} />
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <h2 style={{ margin: 0, fontSize: 18.5, fontWeight: 700 }}>{current.name}</h2>
                    <StatusPill tone={STATUS_TONE[current.status]}>{t(`appStatus.${current.status}`)}</StatusPill>
                  </div>
                  <p style={{ margin: '2px 0 0', fontSize: 13, color: 'var(--ds-muted)' }}>
                    {current.email} · {t('apl.applied', { date: formatDate(current.applied_at) })}
                    {current.evaluation_status === 'done' && ` · ${applicantExperience(current.experience_months, current.required_gate)}`}
                  </p>
                </div>
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                <Link
                  to={`${generatePath(paths.company.applicants, { jobId: String(job.id) })}?selected=${current.application_id}`}
                  className={`${w.btnOutline} ${w.btnSm}`}
                >
                  {t('m6.cInt.openFullEval')}
                </Link>
              </div>
            </div>

            <div className={w.forestPanel}>
              <span style={{ fontSize: 11.5, color: 'var(--ds-ai-on-dark)', fontWeight: 600 }}>{t('m6.cInt.aiFitScore')}</span>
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

          <section className={w.card} style={{ display: 'grid', gap: 14 }}>
            <div className={w.rowBetween}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <AiMark />
                <div>
                  <h3 style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>{t('verify.title')}</h3>
                  <p style={{ margin: 0, fontSize: 12.5, color: 'var(--ds-muted)' }}>{t('verify.lead')}</p>
                </div>
              </div>
              <button
                type="button"
                className={w.btnEmerald}
                disabled={busyId === current.application_id || current.evaluation_status !== 'done'}
                onClick={() => void generate(current.application_id)}
              >
                {busyId === current.application_id ? t('verify.running') : verification ? t('m6.aplDetail.regenQuestions') : t('verify.run')}
              </button>
            </div>

            {current.evaluation_status !== 'done' && (
              <p style={{ margin: 0, fontSize: 13, color: 'var(--ds-muted)' }}>
                {t('m6.cInt.waitEval')}
              </p>
            )}
            {error != null && <InlineError>{errorText(error)}</InlineError>}

            {verification && (
              <div style={{ display: 'grid', gap: 12 }}>
                <AiNotice notice={verification.notice} method={verification.method} />
                {verification.questions.length === 0 ? (
                  <p style={{ margin: 0, fontSize: 13, color: 'var(--ds-muted)' }}>{t('verify.none')}</p>
                ) : (
                  verification.questions.map((item, idx) => (
                    <article key={`${item.criterion_id}-${idx}`} className={w.card} style={{ padding: 16, background: 'var(--ds-sunken)', display: 'grid', gap: 10 }}>
                      <div className={w.rowBetween}>
                        <strong style={{ fontSize: 14.5 }}>{t('verify.question', { n: idx + 1, criterion: item.criterion_name })}</strong>
                        <StatusPill tone="amber">{t('m6.cInt.cvQuoteCheck')}</StatusPill>
                      </div>
                      <p style={{ margin: 0, fontSize: 14.5, fontWeight: 600, color: 'var(--ds-ink)' }}>{item.question}</p>
                      <EvidenceQuote quote={item.cv_quote} source={item.reason} />
                      {item.check_points.length > 0 && (
                        <div>
                          <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--ds-muted)', marginBottom: 4 }}>{t('m6.cInt.listenFor')}</div>
                          <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13, color: 'var(--ds-ink-2)', display: 'grid', gap: 4 }}>
                            {item.check_points.map((pt) => (
                              <li key={pt}>{pt}</li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </article>
                  ))
                )}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
