import { useState } from 'react';
import { generatePath, Link, useLocation, useParams } from 'react-router';
import { ApiError, api } from '@/api/client';
import { errorCode, errorText } from '@/api/errors';
import { useApi } from '@/api/useApi';
import { aiConsentWithdrawn, consentPath, useAuth } from '@/auth/AuthContext';
import { AiBusy, AiMark } from '@/components/common/Ai';
import { AiNotice } from '@/components/common/AiNotice';
import { AiInsightsPanel, CompanyMonogram, designStyles, ScoreRing, StatusPill } from '@/components/common/DesignBlocks';
import { deadlineLabel, experienceLabel, formatDate } from '@/components/common/format';
import { matchView } from '@/components/common/gateDisplay';
import { AlertIcon, ArrowRightIcon, BookmarkFilledIcon, BookmarkIcon, CheckIcon, ChevronLeftIcon, ClockIcon, MapPinIcon } from '@/components/common/icons';
import { ApplicationStatusTag, bandLabel, employmentLabel, ImportanceTag } from '@/components/common/Labels';
import { GateDetail, hasGate } from '@/components/common/RequiredGate';
import { useSavedJobs } from '@/components/common/savedJobs';
import { ErrorPanel, InlineError, Loading } from '@/components/common/States';
import { useConfirmFocus } from '@/components/common/useConfirmFocus';
import ui from '@/components/common/ui.module.css';
import CompanyBlock from '@/components/seeker/CompanyBlock';
import CriteriaPanel from '@/components/seeker/CriteriaPanel';
import JdText from '@/components/seeker/JdText';
import { isScore, preferenceStatus, ScoreBreakdown, ScoreNote } from '@/components/seeker/Match';
import s from '@/components/seeker/seeker.module.css';
import { t } from '@/i18n';
import { paths } from '@/routes/paths';
import { useDocumentTitle } from '@/routes/title';
import w from '@/styles/workspace.module.css';
import type { ApplicationOut } from '@/types/application';
import type { CvOut } from '@/types/cv';
import type { JobOut } from '@/types/job';
import type { JobMatch } from '@/types/recommendation';

/**
 * Job detail (D4, D42, D43, D50): matches the 2-column M6 layout (ui-design/Job seeker · Job detail · *.png)
 * while keeping ApplyPanel independent of required_gate and showing scores only when done and not applied.
 */
export default function JobDetail() {
  const { jobId } = useParams();
  const id = Number(jobId);
  const { user } = useAuth();
  const { isSaved, toggleSave } = useSavedJobs();
  const job = useApi(() => api.job(id), [id, user?.id]);
  const seeker = user?.role === 'seeker';
  const match = useApi(() => (seeker ? loadMatch(id) : Promise.resolve(null)), [id, user?.id]);
  const matchData = match.state.status === 'ok' ? match.state.data : null;

  useDocumentTitle(job.state.status === 'ok' ? job.state.data.title : null);
  const backPath = seeker ? paths.seeker.jobs : paths.jobs;

  if (job.state.status === 'loading') {
    return (
      <div className={w.page}>
        <Loading rows={6} />
      </div>
    );
  }
  if (job.state.status === 'error') {
    const notFound = errorCode(job.state.error) === 'JOB_NOT_FOUND' || (job.state.error instanceof ApiError && job.state.error.status === 422);
    return (
      <div className={w.page}>
        <Link to={backPath} className={w.btnOutline} style={{ justifySelf: 'start' }}>
          <ChevronLeftIcon width={15} height={15} />
          {t('job.backToList')}
        </Link>
        {notFound ? <div className={w.card}>{t('job.notFound')}</div> : <ErrorPanel error={job.state.error} onRetry={job.reload} />}
      </div>
    );
  }

  const data = job.state.data;
  const saved = isSaved(data.id);
  const m = matchData?.match;
  const done = m?.status === 'done' && isScore(m.match_score);
  const view = matchData ? matchView(m, done, matchData.applied) : null;

  return (
    <div className={w.page}>
      <header className={w.head}>
        <div>
          <h1 className={w.title}>{data.title}</h1>
          <p className={w.subtitle}>
            {data.company_name} · {data.location}
            {view === 'score' && done && m ? ` · ${Math.floor(m.match_score!)}% match with your CV` : ''}
          </p>
        </div>
        <div className={w.headActions}>
          <Link to={backPath} className={w.btnOutline}>
            <ChevronLeftIcon width={15} height={15} />
            Back to {seeker ? 'AI Jobs' : 'Jobs'}
          </Link>
        </div>
      </header>

      <div className={seeker ? w.twoCol : undefined} style={!seeker ? { display: 'grid', gap: 18 } : undefined}>
        <div style={{ display: 'grid', gap: 16, minWidth: 0 }}>
          {/* Hero 2-part job card */}
          <section className={w.twoPartCard} style={{ padding: 18 }}>
            <div className={w.cardLeft}>
              <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
                <CompanyMonogram name={data.company_name} size={46} />
                <div style={{ minWidth: 0 }}>
                  <div className={w.chipRow} style={{ gap: 6, marginBottom: 6 }}>
                    <span className={w.pillMetaTag}>{deadlineLabel(data)}</span>
                    <span className={w.pillMetaGray}>{experienceLabel(data.min_experience_years)}</span>
                    {matchData?.applied && <span className={w.pillMetaBlue}>Applied</span>}
                  </div>
                  <h2 style={{ margin: 0, fontSize: 19, fontWeight: 700 }}>{data.title}</h2>
                  <p style={{ margin: '3px 0 0', fontSize: 13, color: 'var(--ds-muted)' }}>
                    {data.company_name} · {employmentLabel(data.employment_type)}
                  </p>
                </div>
              </div>

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px 16px', fontSize: 13, color: 'var(--ds-ink-2)' }}>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                  <MapPinIcon width={14} height={14} /> {data.location}
                </span>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                  <ClockIcon width={14} height={14} /> {employmentLabel(data.employment_type)}
                </span>
                <span>{data.salary_note || t('job.salaryNone')}</span>
              </div>

              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 10,
                  borderTop: '1px solid var(--ds-line-soft)',
                  paddingTop: 12,
                }}
              >
                <span style={{ fontSize: 12, color: 'var(--ds-muted)' }}>
                  {data.deadline ? `Closes ${formatDate(data.deadline)}` : t('common.always')}
                </span>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  {seeker && (
                    <button
                      type="button"
                      className={w.btnOutline}
                      style={{ width: 36, height: 36, padding: 0 }}
                      onClick={() => toggleSave(data.id)}
                      aria-label={saved ? 'Remove bookmark' : 'Save job'}
                    >
                      {saved ? <BookmarkFilledIcon width={15} height={15} /> : <BookmarkIcon width={15} height={15} />}
                    </button>
                  )}
                  {!user && <GuestApply />}
                </div>
              </div>

              {seeker && <ApplyPanel job={data} onApplied={match.reload} />}
            </div>

            {/* Right Deep Forest Score Panel */}
            <div className={w.forestPanel}>
              {seeker && view === 'score' && done && m ? (
                <>
                  <ScoreRing score={m.match_score!} size={84} stroke={5} surface="dark" colorMode="emerald" />
                  <strong style={{ fontSize: 14 }}>{m.match_level ? bandLabel(m.match_level) : 'Scored'}</strong>
                  <ul className={w.forestChecklist}>
                    <li>
                      <CheckIcon width={12} height={12} />
                      {m.categories.length} category scores
                    </li>
                    <li>
                      <CheckIcon width={12} height={12} />
                      {m.criteria.length} criteria evaluated
                    </li>
                  </ul>
                </>
              ) : view === 'applied' ? (
                <>
                  <strong style={{ fontSize: 14 }}>Applied</strong>
                  <span style={{ fontSize: 12, color: 'rgb(255 255 255 / 0.78)' }}>{t('match.applied')}</span>
                </>
              ) : view === 'pending' ? (
                <span style={{ fontSize: 12.5 }}>{t('match.pending')}</span>
              ) : view === 'gateFail' ? (
                <span style={{ fontSize: 12.5 }}>{t('match.gateFail')}</span>
              ) : (
                <>
                  <strong style={{ fontSize: 14 }}>{data.criteria_count} criteria</strong>
                  <span style={{ fontSize: 12, color: 'rgb(255 255 255 / 0.78)' }}>
                    {user ? 'Criteria-based scoring' : 'Log in as seeker to view match'}
                  </span>
                </>
              )}
            </div>
          </section>

          {/* Match breakdown & Gate block */}
          {seeker && matchData && <MatchSection data={matchData} />}

          {/* Where your CV fits / Criteria list */}
          {seeker && view === 'score' && m && m.criteria.length > 0 ? (
            <section className={w.card} style={{ display: 'grid', gap: 14 }}>
              <h2 style={{ margin: 0, fontSize: 16.5, fontWeight: 700 }}>Where your CV fits</h2>
              <div style={{ display: 'grid', gap: 12 }}>
                {m.criteria.map((c) => {
                  const strong = c.score >= 60;
                  return (
                    <div
                      key={c.criterion_id}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: 12,
                        paddingBottom: 12,
                        borderBottom: '1px solid var(--ds-line-soft)',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
                        <span
                          style={{
                            width: 28,
                            height: 28,
                            borderRadius: '50%',
                            background: strong ? '#e6f9f1' : '#fff9ec',
                            color: strong ? '#0b6e4f' : '#b45309',
                            display: 'grid',
                            placeItems: 'center',
                            flex: 'none',
                          }}
                        >
                          {strong ? <CheckIcon width={14} height={14} /> : <AlertIcon width={14} height={14} />}
                        </span>
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontSize: 14, fontWeight: 600 }}>{c.name}</div>
                          <div style={{ fontSize: 12, color: 'var(--ds-muted)' }}>
                            {t(`category.${c.category}`)} · {strong ? 'Matched in CV' : 'Low or missing evidence in CV'}
                          </div>
                        </div>
                      </div>
                      <ImportanceTag level={c.importance} />
                    </div>
                  );
                })}
              </div>
              <p style={{ margin: 0, fontSize: 12, color: 'var(--ds-muted)' }}>
                Per D42, importance labels and unweighted criterion signals are shown; company weights remain private.
              </p>
            </section>
          ) : (
            <CriteriaSection jobId={data.id} scores={matchData?.match?.criteria} />
          )}

          {/* About the role */}
          <section className={w.card} style={{ display: 'grid', gap: 14 }}>
            <h2 style={{ margin: 0, fontSize: 17, fontWeight: 700 }}>About the role</h2>
            <JdText text={data.description} />
            {user && <CompanySection companyId={data.company_id} />}
          </section>
        </div>

        {seeker && <SeekerJobInsights jobId={data.id} cvState={matchData?.cv ?? null} />}
      </div>
    </div>
  );
}

function SeekerJobInsights({ jobId, cvState }: { jobId: number; cvState: CvState | null }) {
  const { user } = useAuth();
  const consentOff = !!user && aiConsentWithdrawn(user);
  const canPrep = !consentOff && cvState !== 'none' && cvState !== 'unconfirmed';
  const roadmap = useApi(() => (canPrep ? api.roadmap(jobId) : Promise.resolve(null)), [jobId, canPrep]);
  const gaps = roadmap.state.status === 'ok' && roadmap.state.data ? roadmap.state.data.gaps : [];

  return (
    <AiInsightsPanel
      title="AI Insights"
      subtitle="Answers from this job and your CV"
      headerAction={
        <Link to={generatePath(paths.seeker.jobPrep, { jobId: String(jobId) })} className={w.btnOutline} style={{ height: 30, padding: '0 12px', fontSize: 12 }}>
          Full prep
        </Link>
      }
    >
      <div className={designStyles.insightsBubble}>
        I compare the job’s skills and requirements against your masked CV so you can prepare before applying.
      </div>

      <div className={designStyles.insightsCard}>
        {consentOff ? (
          <p style={{ margin: 0, fontSize: 13 }}>{t('match.noConsent')}</p>
        ) : !canPrep ? (
          <p style={{ margin: 0, fontSize: 13 }}>Confirm your CV in AI CV Analysis to see missing skills for this role.</p>
        ) : roadmap.state.status === 'loading' ? (
          <Loading rows={3} panel={false} />
        ) : gaps.length === 0 ? (
          <div className={designStyles.insightsMintBubble}>
            All required skills and certificates listed for this role were detected in your CV.
          </div>
        ) : (
          <>
            <strong style={{ fontSize: 13 }}>Skills the JD asks for that your CV lacks:</strong>
            <div className={w.chipRow}>
              {gaps.map((g) => (
                <StatusPill key={`${g.kind}-${g.name}`} tone="amber">{g.name}</StatusPill>
              ))}
            </div>
          </>
        )}
        {roadmap.state.status === 'ok' && roadmap.state.data?.notice && <AiNotice notice={roadmap.state.data.notice} />}
      </div>

      <div className={designStyles.insightsChips}>
        <Link to={generatePath(paths.seeker.jobPrep, { jobId: String(jobId) })} className={designStyles.insightsChip}>
          How should I prepare?
        </Link>
        <Link to={`${paths.seeker.interviews}?jobId=${jobId}`} className={designStyles.insightsChip}>
          Practice AI interview
        </Link>
      </div>
    </AiInsightsPanel>
  );
}

function CompanySection({ companyId }: { companyId: number }) {
  const { state } = useApi(() => api.company(companyId), [companyId]);
  return state.status === 'ok' ? <CompanyBlock company={state.data} /> : null;
}

function CriteriaSection({ jobId, scores }: { jobId: number; scores?: JobMatch['criteria'] | null }) {
  const { user } = useAuth();
  const { state } = useApi(() => api.jobCriteria(jobId), [jobId, user?.id]);
  return state.status === 'ok' ? <CriteriaPanel view={state.data} scores={scores} /> : null;
}

type CvState = 'none' | 'unconfirmed' | 'confirmed' | 'unknown';

interface MatchContext {
  match: JobMatch;
  applied: boolean;
  cv: CvState | null;
}

async function loadMatch(jobId: number): Promise<MatchContext> {
  const [match, mine] = await Promise.all([api.jobMatch(jobId), api.myApplications()]);
  const applied = Array.isArray(mine) && mine.some((a) => a.job_id === jobId);
  const cv = match?.status === 'none' && !applied ? await cvState() : null;
  return { match, applied, cv };
}

async function cvState(): Promise<CvState> {
  try {
    return (await api.myCv()).confirmed ? 'confirmed' : 'unconfirmed';
  } catch (e) {
    return errorCode(e) === 'CV_NOT_FOUND' ? 'none' : 'unknown';
  }
}

function MatchSection({ data }: { data: MatchContext }) {
  const { match, applied } = data;
  const done = match?.status === 'done' && isScore(match.match_score);
  const view = matchView(match, done, applied);
  return (
    <section className={w.card} style={{ display: 'grid', gap: 14 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <AiMark />
        <h2 style={{ margin: 0, fontSize: 16.5, fontWeight: 700 }}>Why this job is a match</h2>
      </div>
      {view === 'score' && done ? (
        <>
          <MatchBreakdown match={match} />
          {match.notice && <AiNotice notice={match.notice} inBox />}
          <ScoreNote />
        </>
      ) : view === 'pending' ? (
        <AiBusy>{t('match.pending')}</AiBusy>
      ) : view === 'applied' ? (
        <p className={ui.caption}>{t('match.applied')}</p>
      ) : view === 'gateFail' ? (
        <p className={ui.caption}>{t('match.gateFail')}</p>
      ) : (
        <NoScore cv={data.cv} />
      )}
      {!applied && hasGate(match?.required_gate) && (
        <div className={s.gateBlock}>
          <h3 className={ui.sectionTitle}>{t('gate.title')}</h3>
          <GateDetail gate={match.required_gate} audience="seeker" />
        </div>
      )}
    </section>
  );
}

function MatchBreakdown({ match }: { match: JobMatch }) {
  const { state } = useApi(() => api.myPreferences(), []);
  return <ScoreBreakdown categories={match.categories} preference={match.preference_score} prefs={preferenceStatus(state)} />;
}

function NoScore({ cv }: { cv: CvState | null }) {
  const { user } = useAuth();
  if (user && aiConsentWithdrawn(user)) return <p className={ui.caption}>{t('match.noConsent')}</p>;
  if (cv === 'none') return <p className={ui.caption}>{t('match.noCv')}</p>;
  if (cv === 'unconfirmed') {
    return (
      <p className={ui.caption}>
        {t('match.cvUnconfirmed')}{' '}
        <Link to={paths.seeker.cv} className={`${ui.linkTone} ${s.inlineAction}`}>
          {t('reco.noCv.action')}
        </Link>
      </p>
    );
  }
  return <p className={ui.caption}>{t(cv === 'confirmed' ? 'match.none' : 'match.noneGeneric')}</p>;
}

function GuestApply() {
  const location = useLocation();
  const next = encodeURIComponent(location.pathname);
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
      <Link to={`${paths.login}?next=${next}`} className={w.btnEmerald} style={{ height: 34, padding: '0 16px' }}>
        {t('job.guestApply')}
      </Link>
      <Link to={paths.register} className={w.btnOutline} style={{ height: 34, padding: '0 14px' }}>
        {t('job.guestRegister')}
      </Link>
    </div>
  );
}

interface ApplyContext {
  application: ApplicationOut | null;
  cv: CvOut | null;
}

async function loadApplyContext(jobId: number): Promise<ApplyContext> {
  const [mine, cv] = await Promise.all([
    api.myApplications(),
    api.myCv().catch((e: unknown) => {
      if (errorCode(e) === 'CV_NOT_FOUND') return null;
      throw e;
    }),
  ]);
  return { application: mine.find((a) => a.job_id === jobId) ?? null, cv };
}

function ApplyPanel({ job, onApplied }: { job: JobOut; onApplied: () => void }) {
  const { user } = useAuth();
  const location = useLocation();
  const { state, setData } = useApi(() => loadApplyContext(job.id), [job.id]);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const focus = useConfirmFocus<HTMLButtonElement, HTMLDivElement, HTMLHeadingElement>(confirming);

  if (state.status !== 'ok') {
    return state.status === 'loading' ? <Loading rows={1} panel={false} /> : <ErrorPanel error={state.error} panel={false} />;
  }

  const { application, cv } = state.data;
  const apply = async () => {
    setBusy(true);
    setError(null);
    try {
      const created = await api.apply(job.id);
      setData({ application: created, cv });
      setConfirming(false);
      onApplied();
    } catch (e) {
      setError(e);
      if (errorCode(e) === 'ALREADY_APPLIED') {
        setData(await loadApplyContext(job.id).catch(() => state.data));
        onApplied();
      }
    } finally {
      setBusy(false);
    }
  };

  let body;
  if (application) {
    body = (
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10 }}>
        <span className={ui.done}>
          <CheckIcon width={16} height={16} />
          {t('job.applied')}
        </span>
        <span style={{ fontSize: 12.5, color: 'var(--ds-muted)' }}>
          {t('job.appliedOn', { date: formatDate(application.created_at) })}
        </span>
        <ApplicationStatusTag status={application.status} />
        <Link to={paths.seeker.applications} className={w.btnOutline} style={{ height: 32, padding: '0 12px', fontSize: 12.5 }}>
          {t('job.viewApplications')}
        </Link>
      </div>
    );
  } else if (job.expired) {
    body = <p className={ui.caption}>{t('job.applyExpired')}</p>;
  } else if (user && aiConsentWithdrawn(user)) {
    body = (
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10 }}>
        <span className={ui.caption}>{t('job.applyWithdrawn')}</span>
        <Link to={consentPath(location.pathname)} className={w.btnEmerald} style={{ height: 34 }}>
          {t('job.applyWithdrawnAction')}
        </Link>
      </div>
    );
  } else if (!cv) {
    body = (
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10 }}>
        <span className={ui.caption}>{t('job.applyNoCv')}</span>
        <Link to={paths.seeker.cv} className={w.btnEmerald} style={{ height: 34 }}>
          {t('job.applyNoCvAction')}
        </Link>
      </div>
    );
  } else if (confirming) {
    body = (
      <div
        ref={focus.regionRef}
        tabIndex={-1}
        role="group"
        aria-label={t('job.applyTitle')}
        style={{
          padding: 12,
          borderRadius: 12,
          background: 'var(--ds-sunken)',
          border: '1px solid var(--ds-line)',
          display: 'grid',
          gap: 8,
        }}
      >
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
          <span style={{ fontSize: 13 }}>{t('job.applyLead')}</span>
          <span className={ui.tag}>{cv.confirmed ? t('job.applyCv', { v: cv.version }) : t('job.applyCvLatest')}</span>
        </div>
        {!cv.confirmed && <span className={ui.caption}>{t('job.applyCvUnconfirmed')}</span>}
        <div style={{ display: 'flex', gap: 8 }}>
          <button type="button" className={w.btnEmerald} style={{ height: 34 }} disabled={busy} onClick={apply}>
            {busy ? t('job.applying') : t('job.applyConfirm')}
          </button>
          <button type="button" className={w.btnOutline} style={{ height: 34 }} disabled={busy} onClick={() => setConfirming(false)}>
            {t('common.cancel')}
          </button>
        </div>
      </div>
    );
  } else {
    body = (
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10 }}>
        <button
          ref={focus.triggerRef}
          type="button"
          className={w.btnEmerald}
          style={{ height: 36, padding: '0 20px' }}
          onClick={() => (setConfirming(true), setError(null))}
        >
          {t('job.apply')}
        </button>
        {!job.expired && (
          <Link to={generatePath(paths.seeker.jobPrep, { jobId: String(job.id) })} className={w.btnOutline} style={{ height: 36 }}>
            {t('job.prep')}
            <ArrowRightIcon width={14} height={14} />
          </Link>
        )}
      </div>
    );
  }

  return (
    <div style={{ display: 'grid', gap: 8 }}>
      <h3 ref={focus.fallbackRef} tabIndex={-1} className={ui.visuallyHidden}>
        {t('job.applyTitle')}
      </h3>
      {body}
      {error != null && !application && <ApplyError error={error} />}
    </div>
  );
}

function ApplyError({ error }: { error: unknown }) {
  const location = useLocation();
  const code = errorCode(error);
  return (
    <InlineError>
      {errorText(error)}{' '}
      {code === 'CV_NOT_CONFIRMED' && <Link to={paths.seeker.cv}>{t('job.applyNoCvAction')}</Link>}
      {code === 'AI_CONSENT_REQUIRED' && <Link to={consentPath(location.pathname)}>{t('job.applyWithdrawnAction')}</Link>}
    </InlineError>
  );
}
