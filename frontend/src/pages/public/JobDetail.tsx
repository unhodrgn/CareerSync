import { useEffect, useState, type ReactNode } from 'react';
import { generatePath, Link, useLocation, useParams } from 'react-router';
import { ApiError, api } from '@/api/client';
import { errorCode, errorText } from '@/api/errors';
import { useApi, useSettled, type ApiState } from '@/api/useApi';
import { usePolling } from '@/api/usePolling';
import { aiConsentWithdrawn, consentPath, useAuth } from '@/auth/AuthContext';
import { AiBusy, AiMark } from '@/components/common/Ai';
import { AiNotice } from '@/components/common/AiNotice';
import { AiInsightsPanel, CompanyMonogram, designStyles, ScoreRing, SegmentedTabPill, StatusPill } from '@/components/common/DesignBlocks';
import { deadlineLabel, experienceLabel, formatDate } from '@/components/common/format';
import { matchView } from '@/components/common/gateDisplay';
import {
  AlertIcon,
  ArrowRightIcon,
  BookmarkFilledIcon,
  BookmarkIcon,
  CheckIcon,
  ChevronLeftIcon,
  ClockIcon,
  DollarIcon,
  MapPinIcon,
  SparkleIcon,
  UserIcon,
  VideoIcon,
} from '@/components/common/icons';
import { ApplicationStatusTag, bandLabel, employmentLabel, ImportanceTag } from '@/components/common/Labels';
import { GateDetail, hasGate } from '@/components/common/RequiredGate';
import { useSavedJobs } from '@/components/common/savedJobs';
import { ErrorPanel, InlineError, Loading } from '@/components/common/States';
import { useConfirmFocus } from '@/components/common/useConfirmFocus';
import ui from '@/components/common/ui.module.css';
import { onTabListKey } from '@/components/common/tabKeys';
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
import type { RoadmapOut } from '@/types/career';
import type { JobMatch } from '@/types/recommendation';

/**
 * Job detail (D4, D42, D43, D50): matches the 2-column M6 layout (ui-design/Job seeker · Job detail · *.png)
 * while keeping ApplyPanel independent of required_gate and showing scores only when done and not applied.
 */
export default function JobDetail() {
  const { jobId } = useParams();
  const id = Number(jobId);
  const validId = Number.isInteger(id) && id > 0;
  const { user } = useAuth();
  const { isSaved, toggleSave } = useSavedJobs();
  const job = useApi(
    () => (validId ? api.job(id) : Promise.reject(new ApiError(404, 'JOB_NOT_FOUND', 'Job not found'))),
    [id, validId, user?.id],
    { cacheKey: validId ? `job:${id}` : undefined },
  );
  const seeker = user?.role === 'seeker';
  const [tab, setTab] = useState<'details' | 'match'>('details');
  useEffect(() => {
    setTab('details');
  }, [id]);
  const match = useApi(() => (seeker && validId ? loadSeekerContext(id) : Promise.resolve(null)), [id, validId, seeker, user?.id]);
  const matchData = match.state.status === 'ok' ? match.state.data : null;
  usePolling(matchData?.match?.status === 'pending' && !matchData.applied, match.refresh);

  // The page is drawn once the seeker's own context has settled: score, apply state and tabs would push the rest down.
  // Only the first load waits; a reload (after applying) keeps the page.
  const contextSettled = useSettled(match.state);
  const companyId = user && job.state.status === 'ok' ? job.state.data.company_id : null;
  const company = useApi(() => (companyId === null ? Promise.resolve(null) : api.company(companyId)), [companyId]);
  // What stands below the company block waits for it, for the same reason
  const companySettled = company.state.status === 'error' || !!company.state.data;

  useDocumentTitle(job.state.status === 'ok' ? job.state.data.title : null);
  const backPath = seeker ? paths.seeker.jobs : paths.jobs;

  if (job.state.status === 'loading' || (job.state.status === 'ok' && seeker && !contextSettled)) {
    return (
      <div className={w.page}>
        <Loading rows={6} />
      </div>
    );
  }
  if (job.state.status === 'error') {
    const notFound =
      errorCode(job.state.error) === 'JOB_NOT_FOUND' || (job.state.error instanceof ApiError && job.state.error.status === 422);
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
      <nav aria-label={t('common.breadcrumb')}>
        <Link
          to={backPath}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 4,
            fontSize: 13,
            fontWeight: 500,
            color: 'var(--ds-muted)',
            textDecoration: 'none',
          }}
        >
          <ChevronLeftIcon width={14} height={14} />
          {seeker ? t('m6.jobDetail.backToAiJobs') : t('m6.jobDetail.backToJobs')}
        </Link>
      </nav>

      <div className={seeker ? w.twoCol : w.stackLg}>
        <div className={w.stackMd}>
          {/* Hero 2-part job card */}
          <section className={w.twoPartCard} style={{ padding: 20, gap: 16 }}>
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
                <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10 }}>
                  <span className={w.roleAvatar}>
                    <CompanyMonogram name={data.company_name} size={34} />
                  </span>
                  <span style={{ fontSize: 14.5, fontWeight: 600, color: 'var(--ds-ink)' }}>{data.company_name}</span>
                  <span className={w.pillMetaTag}>{deadlineLabel(data)}</span>
                  <span className={w.pillMetaGray}>{experienceLabel(data.min_experience_years)}</span>
                  {matchData?.applied && <span className={w.pillMetaBlue}>{t('job.applied')}</span>}
                </div>

                <h1
                  style={{
                    margin: 0,
                    fontSize: 'clamp(22px, 2.2vw, 26px)',
                    fontWeight: 700,
                    letterSpacing: '-0.025em',
                    lineHeight: 1.2,
                    color: 'var(--ds-ink)',
                  }}
                >
                  {data.title}
                </h1>

                <div
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    alignItems: 'center',
                    gap: '8px 18px',
                    fontSize: 13,
                    color: 'var(--ds-ink-2)',
                  }}
                >
                  {data.location?.trim() && (
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                      <MapPinIcon width={14} height={14} style={{ color: 'var(--ds-muted)', flex: 'none' }} />
                      {data.location}
                    </span>
                  )}
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                    <ClockIcon width={14} height={14} style={{ color: 'var(--ds-muted)', flex: 'none' }} />
                    {employmentLabel(data.employment_type)}
                  </span>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                    <DollarIcon width={14} height={14} style={{ color: 'var(--ds-muted)', flex: 'none' }} />
                    {data.salary_note || t('job.salaryNone')}
                  </span>
                </div>
              </div>

              <div
                style={{
                  borderTop: '1px solid var(--ds-line-soft)',
                  paddingTop: 14,
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  gap: 10,
                }}
              >
                {seeker ? (
                  <ApplyPanel
                    job={data}
                    contextState={match.state}
                    onApplied={match.reload}
                    bookmark={
                      <button
                        type="button"
                        className={`${w.btnOutline} ${w.btnIcon}`}
                        onClick={() => toggleSave(data.id)}
                        aria-label={saved ? t('m6.jobs.removeBookmark') : t('m6.jobs.saveBookmark')}
                      >
                        {saved ? <BookmarkFilledIcon width={15} height={15} /> : <BookmarkIcon width={15} height={15} />}
                      </button>
                    }
                  />
                ) : (
                  !user && <GuestApply />
                )}
              </div>
            </div>

            {/* Right Deep Forest Score Panel */}
            <div
              className={w.forestPanel}
              style={{
                padding: '14px 12px',
                gap: 8,
                minHeight: 112,
                outlineOffset: -4,
                cursor: seeker && tab === 'details' ? 'pointer' : undefined,
              }}
              onClick={seeker && tab === 'details' ? () => setTab('match') : undefined}
              role={seeker && tab === 'details' ? 'button' : undefined}
              tabIndex={seeker && tab === 'details' ? 0 : undefined}
              onKeyDown={
                seeker && tab === 'details'
                  ? (e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setTab('match');
                      }
                    }
                  : undefined
              }
            >
              {seeker && view === 'score' && done && m ? (
                <>
                  <ScoreRing score={m.match_score!} size={84} stroke={5} surface="dark" colorMode="emerald" />
                  <strong style={{ fontSize: 14 }}>{m.match_level ? bandLabel(m.match_level) : t('match.heading')}</strong>
                  <ul className={w.forestChecklist}>
                    <li>
                      <CheckIcon width={12} height={12} />
                      {t('m6.jobDetail.categoryScores', { n: m.categories.length })}
                    </li>
                    <li>
                      <CheckIcon width={12} height={12} />
                      {t('m6.jobDetail.criteriaEvaluated', { n: m.criteria.length })}
                    </li>
                  </ul>
                  <span
                    aria-hidden={tab !== 'details'}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 4,
                      fontSize: 'var(--ds-text-tiny)',
                      fontWeight: 600,
                      color: 'var(--ds-ai-on-dark)',
                      marginTop: 2,
                      visibility: tab === 'details' ? 'visible' : 'hidden',
                    }}
                  >
                    {t('m6.jobDetail.viewMatchDetail')}
                    <ArrowRightIcon width={12} height={12} />
                  </span>
                </>
              ) : view === 'applied' ? (
                <>
                  <strong style={{ fontSize: 'var(--ds-text-card-title)' }}>{t('job.applied')}</strong>
                  <span style={{ color: 'var(--ds-on-match-muted)' }}>{t('match.applied')}</span>
                </>
              ) : view === 'pending' ? (
                <span>{t('match.pending')}</span>
              ) : view === 'gateFail' ? (
                <span>{t('match.gateFail')}</span>
              ) : (
                <>
                  <strong style={{ fontSize: 14 }}>{t('m6.dash.criteriaCount', { n: data.criteria_count })}</strong>
                  <span style={{ fontSize: 12, color: 'var(--ds-on-match-muted)' }}>
                    {user ? t('m6.jobDetail.criteriaScoring') : t('m6.jobDetail.loginToMatch')}
                  </span>
                </>
              )}
            </div>
          </section>

          {seeker && (
            <div
              className={designStyles.segmented}
              role="tablist"
              onKeyDown={onTabListKey}
              aria-label={data.title}
              style={{ justifySelf: 'start' }}
            >
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'details'}
                tabIndex={tab === 'details' ? 0 : -1}
                className={designStyles.segBtn}
                data-active={tab === 'details'}
                onClick={() => setTab('details')}
              >
                {tab === 'details' && <SegmentedTabPill layoutId="job-detail-tabs" />}
                <span className={designStyles.segLabel}>{t('m6.jobDetail.tabDetails')}</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'match'}
                tabIndex={tab === 'match' ? 0 : -1}
                className={designStyles.segBtn}
                data-active={tab === 'match'}
                onClick={() => setTab('match')}
              >
                {tab === 'match' && <SegmentedTabPill layoutId="job-detail-tabs" />}
                <span className={designStyles.segLabel}>
                  {view === 'score' && done && m
                    ? t('m6.jobDetail.tabMatchScore', { n: Math.floor(m.match_score!) })
                    : t('m6.jobDetail.tabMatch')}
                </span>
              </button>
            </div>
          )}

          {(!seeker || tab === 'details') && (
            <>
              <section className={w.card} style={{ display: 'grid', gap: 18 }}>
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))',
                    gap: 10,
                  }}
                >
                  <div
                    style={{
                      padding: '10px 12px',
                      borderRadius: 12,
                      background: 'var(--ds-sunken)',
                      border: '1px solid var(--ds-line-soft)',
                      display: 'grid',
                      gap: 3,
                    }}
                  >
                    <span style={{ fontSize: 'var(--ds-text-tiny)', color: 'var(--ds-muted)' }}>{t('m6.jobDetail.overviewExp')}</span>
                    <strong style={{ fontSize: 13.5, color: 'var(--ds-ink)' }}>{experienceLabel(data.min_experience_years)}</strong>
                  </div>
                  <div
                    style={{
                      padding: '10px 12px',
                      borderRadius: 12,
                      background: 'var(--ds-sunken)',
                      border: '1px solid var(--ds-line-soft)',
                      display: 'grid',
                      gap: 3,
                    }}
                  >
                    <span style={{ fontSize: 'var(--ds-text-tiny)', color: 'var(--ds-muted)' }}>{t('m6.jobDetail.overviewType')}</span>
                    <strong style={{ fontSize: 13.5, color: 'var(--ds-ink)' }}>{employmentLabel(data.employment_type)}</strong>
                  </div>
                  <div
                    style={{
                      padding: '10px 12px',
                      borderRadius: 12,
                      background: 'var(--ds-sunken)',
                      border: '1px solid var(--ds-line-soft)',
                      display: 'grid',
                      gap: 3,
                    }}
                  >
                    <span style={{ fontSize: 'var(--ds-text-tiny)', color: 'var(--ds-muted)' }}>{t('m6.jobDetail.overviewSalary')}</span>
                    <strong style={{ fontSize: 13.5, color: 'var(--ds-ink)' }}>{data.salary_note || t('job.salaryNone')}</strong>
                  </div>
                  <div
                    style={{
                      padding: '10px 12px',
                      borderRadius: 12,
                      background: 'var(--ds-sunken)',
                      border: '1px solid var(--ds-line-soft)',
                      display: 'grid',
                      gap: 3,
                    }}
                  >
                    <span style={{ fontSize: 'var(--ds-text-tiny)', color: 'var(--ds-muted)' }}>{t('m6.jobDetail.overviewDeadline')}</span>
                    <strong style={{ fontSize: 13.5, color: 'var(--ds-ink)' }}>
                      {data.deadline ? formatDate(data.deadline) : t('common.always')}
                    </strong>
                  </div>
                </div>

                <div style={{ display: 'grid', gap: 12 }}>
                  <div className={w.rowBetween} style={{ gap: 10 }}>
                    <h2 style={{ margin: 0, fontSize: 'var(--ds-text-heading)', fontWeight: 700 }}>{t('m6.jobDetail.aboutRole')}</h2>
                    <div
                      style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 12, fontSize: 12.5, color: 'var(--ds-muted)' }}
                    >
                      {data.published_at && <span>{t('m6.jobDetail.postedOn', { date: formatDate(data.published_at) })}</span>}
                      {typeof data.applicant_count === 'number' && (
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                          <UserIcon width={13} height={13} />
                          {t('m6.jobDetail.applicantsCount', { n: data.applicant_count })}
                        </span>
                      )}
                    </div>
                  </div>
                  <JdText text={data.description} />
                </div>
              </section>

              {company.state.data && (
                <section className={w.card}>
                  <CompanyBlock company={company.state.data} standalone />
                </section>
              )}
              {!seeker && (!user || companySettled) && <CriteriaSection jobId={data.id} scores={matchData?.match?.criteria} />}
            </>
          )}

          {seeker && tab === 'match' && (
            <>
              {match.state.status === 'loading' ? (
                <section className={w.card}>
                  <Loading rows={4} panel={false} />
                </section>
              ) : match.state.status === 'error' ? (
                <ErrorPanel error={match.state.error} onRetry={match.reload} />
              ) : (
                <>
                  {matchData && <MatchSection data={matchData} />}
                  {!(view === 'score' && done && m && m.criteria.length > 0) && (
                    <CriteriaSection jobId={data.id} scores={matchData?.match?.criteria} />
                  )}
                </>
              )}
            </>
          )}
        </div>

        {seeker && companySettled && (
          <SeekerJobInsights
            key={data.id}
            jobId={data.id}
            cvState={matchData?.cvState ?? null}
            loading={match.state.status === 'loading'}
          />
        )}
      </div>

      {seeker && companySettled && matchData?.match?.status === 'done' && (
        <footer style={{ marginTop: 4 }}>
          <ScoreNote notice={matchData.match.notice} />
        </footer>
      )}
    </div>
  );
}

function SeekerJobInsights({ jobId, cvState, loading }: { jobId: number; cvState: CvState | null; loading: boolean }) {
  const { user } = useAuth();
  const consentOff = !!user && aiConsentWithdrawn(user);
  const canPrep = !consentOff && !loading && cvState !== null && cvState !== 'none' && cvState !== 'unconfirmed';
  const [roadmapData, setRoadmapData] = useState<RoadmapOut | null>(null);
  const [roadmapBusy, setRoadmapBusy] = useState(false);
  const [roadmapError, setRoadmapError] = useState<unknown>(null);

  const checkGaps = async () => {
    if (!canPrep || roadmapBusy) return;
    setRoadmapBusy(true);
    setRoadmapError(null);
    try {
      setRoadmapData(await api.roadmap(jobId));
    } catch (e) {
      setRoadmapError(e);
    } finally {
      setRoadmapBusy(false);
    }
  };

  const gaps = roadmapData?.gaps ?? [];

  return (
    <AiInsightsPanel title={t('m6.jobDetail.readinessTitle')} subtitle={t('m6.jobDetail.readinessSub')}>
      {consentOff ? (
        <p className={designStyles.insightsNote}>{t('match.noConsent')}</p>
      ) : loading ? (
        <Loading rows={2} panel={false} />
      ) : !canPrep ? (
        <div className={designStyles.insightsSection}>
          <p className={designStyles.insightsNote}>{t('m6.jobDetail.confirmCvForGaps')}</p>
          <Link to={paths.seeker.cv} className={w.btnEmerald}>
            {t('m6.jobDetail.goToCvAnalysis')}
          </Link>
        </div>
      ) : roadmapBusy ? (
        <Loading rows={3} panel={false} />
      ) : roadmapError != null ? (
        <ErrorPanel error={roadmapError} onRetry={checkGaps} panel={false} />
      ) : !roadmapData ? (
        <div className={designStyles.insightsSection}>
          <p className={designStyles.insightsNote}>{t('prep.gaps.lead')}</p>
          <button type="button" className={`${w.btnEmeraldSoft} ${w.btnSm}`} style={{ justifySelf: 'start' }} onClick={checkGaps}>
            <SparkleIcon width={14} height={14} />
            {t('prep.tab.gaps')}
          </button>
        </div>
      ) : gaps.length === 0 ? (
        <div className={designStyles.insightsSection}>
          <div className={designStyles.insightsMintCallout}>{t('m6.jobDetail.allSkillsPresent')}</div>
          <AiNotice notice={roadmapData.notice} method={roadmapData.method} />
        </div>
      ) : (
        <div className={designStyles.insightsSection}>
          <h3 className={designStyles.insightsSectionTitle}>{t('m6.jobDetail.missingFromCv')}</h3>
          <div className={w.chipRow}>
            {gaps.map((g) => (
              <StatusPill key={`${g.kind}-${g.name}`} tone="amber">
                {g.name}
              </StatusPill>
            ))}
          </div>
          <AiNotice notice={roadmapData.notice} method={roadmapData.method} />
        </div>
      )}

      <div className={designStyles.insightsActions}>
        <Link to={generatePath(paths.seeker.jobPrep, { jobId: String(jobId) })} className={w.btnInk}>
          {t('job.prep')}
        </Link>
        <Link to={`${paths.seeker.interviews}?jobId=${jobId}`} className={w.btnOutline} style={{ paddingInline: 8 }}>
          <VideoIcon width={14} height={14} />
          {t('m6.jobDetail.practiceInterview')}
        </Link>
      </div>
    </AiInsightsPanel>
  );
}

function CriteriaSection({ jobId, scores }: { jobId: number; scores?: JobMatch['criteria'] | null }) {
  const { user } = useAuth();
  const { state } = useApi(() => api.jobCriteria(jobId), [jobId, user?.id]);
  return state.status === 'ok' ? <CriteriaPanel view={state.data} scores={scores} /> : null;
}

type CvState = 'none' | 'unconfirmed' | 'confirmed' | 'unknown';

interface SeekerJobContext {
  match: JobMatch;
  application: ApplicationOut | null;
  applied: boolean;
  cv: CvOut | null;
  cvState: CvState;
}

async function loadSeekerContext(jobId: number): Promise<SeekerJobContext> {
  const [match, mine, cvResult] = await Promise.all([
    api.jobMatch(jobId),
    api.myApplications(),
    api.myCv().then(
      (cv): { cv: CvOut | null; state: CvState } => ({ cv, state: cv.confirmed ? 'confirmed' : 'unconfirmed' }),
      (e: unknown): { cv: CvOut | null; state: CvState } => ({
        cv: null,
        state: errorCode(e) === 'CV_NOT_FOUND' ? 'none' : 'unknown',
      }),
    ),
  ]);
  const application = Array.isArray(mine) ? (mine.find((a) => a.job_id === jobId) ?? null) : null;
  return { match, application, applied: application !== null, cv: cvResult.cv, cvState: cvResult.state };
}

function MatchSection({ data }: { data: SeekerJobContext }) {
  const { match, applied } = data;
  const done = match?.status === 'done' && isScore(match.match_score);
  const view = matchView(match, done, applied);
  return (
    <section className={w.card} style={{ display: 'grid', gap: 16 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <AiMark />
        <h2 style={{ margin: 0, fontSize: 'var(--ds-text-heading)', fontWeight: 700 }}>{t('m6.jobDetail.whyMatch')}</h2>
      </div>
      {view === 'score' && done ? (
        <>
          <MatchBreakdown match={match} />
          {match.criteria.length > 0 && (
            <div style={{ display: 'grid', gap: 12, paddingTop: 14, borderTop: '1px solid var(--ds-line-soft)' }}>
              <h3 style={{ margin: 0, fontSize: 14.5, fontWeight: 700, color: 'var(--ds-ink)' }}>{t('m6.jobDetail.whereFits')}</h3>
              <div style={{ display: 'grid' }}>
                {match.criteria.map((c, idx) => {
                  const strong = c.score >= 60;
                  const last = idx === match.criteria.length - 1;
                  return (
                    <div
                      key={c.criterion_id}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: 12,
                        padding: '10px 0',
                        borderBottom: last ? 'none' : '1px solid var(--ds-line-soft)',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
                        <span
                          style={{
                            width: 28,
                            height: 28,
                            borderRadius: '50%',
                            background: strong ? 'var(--ds-emerald-soft)' : 'var(--color-gap-soft)',
                            color: strong ? 'var(--ds-emerald-text)' : 'var(--color-gap)',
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
                            {t(`category.${c.category}`)} · {strong ? t('m6.jobDetail.matchedInCv') : t('m6.jobDetail.lowEvidence')}
                          </div>
                        </div>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flex: 'none' }}>
                        <ImportanceTag level={c.importance} />
                        {isScore(c.score) && (
                          <ScoreRing score={c.score} size={36} stroke={3} unit="" colorMode={strong ? 'emerald' : 'auto'} />
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
              <p style={{ margin: 0, fontSize: 12, color: 'var(--ds-muted)' }}>{t('m6.jobDetail.weightsPrivateNote')}</p>
            </div>
          )}
        </>
      ) : view === 'pending' ? (
        <AiBusy>{t('match.pending')}</AiBusy>
      ) : view === 'applied' ? (
        <p className={w.mutedText}>{t('match.applied')}</p>
      ) : view === 'gateFail' ? (
        <p className={w.mutedText}>{t('match.gateFail')}</p>
      ) : (
        <NoScore cv={data.cvState} />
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
  const { state } = useApi(() => api.myPreferences(), [], { cacheKey: 'myPreferences' });
  return <ScoreBreakdown categories={match.categories} preference={match.preference_score} prefs={preferenceStatus(state)} hideTitle />;
}

function NoScore({ cv }: { cv: CvState | null }) {
  const { user } = useAuth();
  if (user && aiConsentWithdrawn(user)) return <p className={w.mutedText}>{t('match.noConsent')}</p>;
  if (cv === 'none') return <p className={w.mutedText}>{t('match.noCv')}</p>;
  if (cv === 'unconfirmed') {
    return (
      <p className={w.mutedText}>
        {t('match.cvUnconfirmed')}{' '}
        <Link to={paths.seeker.cv} className={`${ui.linkTone} ${s.inlineAction}`}>
          {t('reco.noCv.action')}
        </Link>
      </p>
    );
  }
  return <p className={w.mutedText}>{t(cv === 'confirmed' ? 'match.none' : 'match.noneGeneric')}</p>;
}

function GuestApply() {
  const location = useLocation();
  const next = encodeURIComponent(location.pathname);
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10 }}>
      <Link to={`${paths.login}?next=${next}`} className={w.btnEmerald} style={{ height: 34, padding: '0 16px' }}>
        {t('job.guestApply')}
      </Link>
      <Link to={paths.register} className={w.btnOutline} style={{ height: 34, padding: '0 14px' }}>
        {t('job.guestRegister')}
      </Link>
    </div>
  );
}

function ApplyPanel({
  job,
  contextState,
  onApplied,
  bookmark,
}: {
  job: JobOut;
  contextState: ApiState<SeekerJobContext | null>;
  onApplied: () => void;
  bookmark?: ReactNode;
}) {
  const { user } = useAuth();
  const location = useLocation();
  const [createdApp, setCreatedApp] = useState<ApplicationOut | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const focus = useConfirmFocus<HTMLButtonElement, HTMLDivElement, HTMLHeadingElement>(confirming);

  useEffect(() => {
    setCreatedApp(null);
    setConfirming(false);
    setError(null);
  }, [job.id]);

  if (contextState.status !== 'ok' || !contextState.data) {
    return contextState.status === 'error' ? (
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10 }}>
        <ErrorPanel error={contextState.error} onRetry={onApplied} panel={false} />
        {bookmark}
      </div>
    ) : (
      <div style={{ minHeight: 38, width: '100%' }}>
        <Loading rows={1} panel={false} />
      </div>
    );
  }

  const application = createdApp ?? contextState.data.application;
  const { cv } = contextState.data;
  const apply = async () => {
    setBusy(true);
    setError(null);
    try {
      const created = await api.apply(job.id);
      setCreatedApp(created);
      setConfirming(false);
      onApplied();
    } catch (e) {
      setError(e);
      if (errorCode(e) === 'ALREADY_APPLIED') {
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
        <span style={{ fontSize: 12.5, color: 'var(--ds-muted)' }}>{t('job.appliedOn', { date: formatDate(application.created_at) })}</span>
        <ApplicationStatusTag status={application.status} />
        <Link to={paths.seeker.applications} className={w.btnOutline} style={{ height: 32, padding: '0 12px', fontSize: 12.5 }}>
          {t('job.viewApplications')}
        </Link>
        {bookmark}
      </div>
    );
  } else if (job.expired) {
    body = (
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10 }}>
        <p className={w.mutedText}>{t('job.applyExpired')}</p>
        {bookmark}
      </div>
    );
  } else if (user && aiConsentWithdrawn(user)) {
    body = (
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10 }}>
        <span className={w.mutedText}>{t('job.applyWithdrawn')}</span>
        <Link to={consentPath(location.pathname)} className={w.btnEmerald} style={{ height: 34 }}>
          {t('job.applyWithdrawnAction')}
        </Link>
        {bookmark}
      </div>
    );
  } else if (!cv) {
    body = (
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10 }}>
        <span className={w.mutedText}>{t('job.applyNoCv')}</span>
        <Link to={paths.seeker.cv} className={w.btnEmerald} style={{ height: 34 }}>
          {t('job.applyNoCvAction')}
        </Link>
        {bookmark}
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
          <span>{t('job.applyLead')}</span>
          <span className={ui.tag}>{cv.confirmed ? t('job.applyCv', { v: cv.version }) : t('job.applyCvLatest')}</span>
        </div>
        {!cv.confirmed && <span className={w.mutedText}>{t('job.applyCvUnconfirmed')}</span>}
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
          <button type="button" className={w.btnEmerald} style={{ height: 34 }} disabled={busy} onClick={apply}>
            {busy ? t('job.applying') : t('job.applyConfirm')}
          </button>
          <button type="button" className={w.btnOutline} style={{ height: 34 }} disabled={busy} onClick={() => setConfirming(false)}>
            {t('common.cancel')}
          </button>
          {bookmark}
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
          style={{ minWidth: 116 }}
          onClick={() => (setConfirming(true), setError(null))}
        >
          {t('job.apply')}
        </button>
        {bookmark}
      </div>
    );
  }

  return (
    <div style={{ display: 'grid', gap: 8, width: '100%' }}>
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
      {errorText(error)} {code === 'CV_NOT_CONFIRMED' && <Link to={paths.seeker.cv}>{t('job.applyNoCvAction')}</Link>}
      {code === 'AI_CONSENT_REQUIRED' && <Link to={consentPath(location.pathname)}>{t('job.applyWithdrawnAction')}</Link>}
    </InlineError>
  );
}
