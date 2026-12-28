import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';
import { api } from '@/api/client';
import { errorText } from '@/api/errors';
import { useApi, useSettled } from '@/api/useApi';
import { aiConsentWithdrawn, consentPath, useAuth } from '@/auth/AuthContext';
import { designStyles, SegmentedTabPill } from '@/components/common/DesignBlocks';
import { SparkleIcon } from '@/components/common/icons';
import { cx } from '@/components/common/Page';
import { Blocked, Empty, ErrorPanel, Loading } from '@/components/common/States';
import { onTabListKey } from '@/components/common/tabKeys';
import type { Locale } from '@/components/common/locale';
import { getLocale, t } from '@/i18n';
import { paths } from '@/routes/paths';
import w from '@/styles/workspace.module.css';
import type { FeedbackOut, SessionSummaryOut } from '@/types/interview';
import { FeedbackReport } from './FeedbackReport';
import { HistoryPanel } from './HistoryPanel';
import css from './Interviews.module.css';
import { formatElapsed, isActiveSessionStatus } from './labels';
import { EndedBanner, LiveStudio, Lobby, OpenSessionBanner, type Depth } from './RoomPanel';
import { useInterviewRoom } from './useInterviewRoom';

type InterviewTab = 'room' | 'history' | 'feedback';
const HISTORY_PAGE = 30;

/**
 * Job Seeker AI Voice & Simli Avatar Interview Studio: the room (useInterviewRoom), the session history and the D63 rubric
 * feedback without scores or verdicts.
 */
export default function SeekerInterviews() {
  const { user } = useAuth();
  const [params] = useSearchParams();
  const initialJobId = Number(params.get('jobId')) || null;

  const consent = useApi(() => api.interviewConsent(), []);
  const jobs = useApi(() => api.jobs({ limit: 40, offset: 0 }), []);
  const history = useApi(() => api.interviewSessions({ limit: HISTORY_PAGE }), []);
  // Older pages loaded with "Load more" (cursor `next_before_id`); any reload of the first page starts again from it
  const [older, setOlder] = useState<{ items: SessionSummaryOut[]; next: number | null } | null>(null);
  const [loadingOlder, setLoadingOlder] = useState(false);
  useEffect(() => setOlder(null), [history.state]);
  const historyItems = history.state.status === 'ok' ? [...history.state.data.items, ...(older?.items ?? [])] : [];
  const historyNext = older ? older.next : history.state.status === 'ok' ? history.state.data.next_before_id : null;
  const loadOlder = async () => {
    if (historyNext === null || loadingOlder) return;
    setLoadingOlder(true);
    try {
      const page = await api.interviewSessions({ limit: HISTORY_PAGE, before_id: historyNext });
      setOlder((prev) => ({ items: [...(prev?.items ?? []), ...page.items], next: page.next_before_id }));
    } catch {
      // The button stays, so the seeker can try again
    } finally {
      setLoadingOlder(false);
    }
  };

  const settled = useSettled(consent.state, jobs.state, history.state);

  const [tab, setTab] = useState<InterviewTab>('room');
  const [jobId, setJobId] = useState<number | null>(initialJobId);
  const [depth, setDepth] = useState<Depth>(2);
  const [language, setLanguage] = useState<Locale>(getLocale);
  const [agreed, setAgreed] = useState(false);

  const [feedbackId, setFeedbackId] = useState<number | null>(null);
  const [feedback, setFeedback] = useState<FeedbackOut | null>(null);
  const [feedbackBusy, setFeedbackBusy] = useState(false);
  const [feedbackError, setFeedbackError] = useState<unknown>(null);

  const room = useInterviewRoom({ reloadHistory: history.reload, onFinished: setFeedbackId });
  const { session, roomState, isInRoom } = room;

  const jobItems = jobs.state.status === 'ok' ? jobs.state.data.items : [];
  const effectiveJobId = jobId ?? jobItems[0]?.id ?? null;
  const selectedJob = jobItems.find((j) => j.id === effectiveJobId) ?? null;

  if (user && aiConsentWithdrawn(user)) {
    return (
      <div className={w.page}>
        <div className={w.head}>
          <div>
            <h1 className={w.title}>{t('page.seeker.interviews.title')}</h1>
            <p className={w.subtitle}>{t('m6.sInt.subtitle')}</p>
          </div>
        </div>
        <Blocked
          title={t('m6.sInt.consentTitle')}
          body={t('m6.sInt.consentBody')}
          to={consentPath(paths.seeker.interviews)}
          action={t('m6.sInt.consentAction')}
        />
      </div>
    );
  }

  // The lobby centres its texts and the tabs show a count: drawn once, with everything in place
  if (!settled) {
    return (
      <div className={w.page}>
        <Loading rows={6} />
      </div>
    );
  }

  const startNew = () => {
    if (!effectiveJobId || consent.state.status !== 'ok' || !agreed) return;
    void room.start({ jobId: effectiveJobId, consentVersion: consent.state.data.version, depth, language });
  };

  const loadFeedback = async (id: number) => {
    setTab('feedback');
    setFeedbackId(id);
    setFeedbackBusy(true);
    setFeedbackError(null);
    try {
      setFeedback(await api.interviewFeedback(id));
    } catch (e) {
      setFeedbackError(e);
    } finally {
      setFeedbackBusy(false);
    }
  };

  const inspectHistorySession = async (item: SessionSummaryOut) => {
    try {
      const detail = await api.interviewSession(item.id);
      room.setSession(detail);
      setFeedbackId(detail.id);
      const active = isActiveSessionStatus(detail.status);
      setTab(active ? 'room' : 'feedback');
      if (!active) void loadFeedback(detail.id);
    } catch (e) {
      room.setRoomError(errorText(e));
    }
  };

  const onDeleted = (id: number) => {
    if (feedbackId === id) {
      setFeedbackId(null);
      setFeedback(null);
    }
    history.reload();
  };

  const activeServerSession = history.state.status === 'ok' ? history.state.data.active : null;
  const activeRoleTitle =
    session?.job_title ?? (selectedJob ? `${selectedJob.title} · ${selectedJob.company_name}` : t('m6.sInt.studioTitle'));
  const feedbackMeta = history.state.status === 'ok' && feedbackId ? (historyItems.find((it) => it.id === feedbackId) ?? null) : null;

  const practiceAgain = (targetJobId?: number | null) => {
    if (targetJobId) setJobId(targetJobId);
    room.reset();
    setTab('room');
  };

  return (
    <div className={w.page}>
      <div className={cx(w.rowBetween, css.headRow)}>
        <div className={designStyles.segmented} role="tablist" onKeyDown={onTabListKey} aria-label={t('page.seeker.interviews.title')}>
          {(
            [
              ['room', t('m6.sInt.tabRoom')],
              ['history', `${t('m6.sInt.tabHistory')}${history.state.status === 'ok' ? ` (${historyItems.length})` : ''}`],
              ['feedback', t('m6.sInt.tabFeedback')],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={tab === key}
              tabIndex={tab === key ? 0 : -1}
              className={designStyles.segBtn}
              data-active={tab === key}
              onClick={() => setTab(key)}
            >
              {tab === key && <SegmentedTabPill layoutId="seeker-interviews-tabs" />}
              <span className={designStyles.segLabel}>
                {key === 'room' && isInRoom && <span aria-hidden="true" className={css.roomDot} />}
                {label}
              </span>
            </button>
          ))}
        </div>

        {isInRoom && tab !== 'room' && (
          <button type="button" className={cx(w.pillMetaTag, css.liveBadge)} onClick={() => setTab('room')}>
            <span className={w.liveDot} />
            {roomState === 'live' ? `${t('m6.sInt.liveBadge')} · ${formatElapsed(room.elapsedSec)}` : t('m6.sInt.connectingBadge')}
          </button>
        )}
      </div>

      {/* Hidden container for remote WebRTC audio tracks */}
      <div ref={room.audioContainerRef} hidden aria-hidden="true" />

      {tab === 'room' && (
        <div className={w.stackMd}>
          {activeServerSession && roomState === 'idle' && (
            <OpenSessionBanner
              session={activeServerSession}
              busy={room.busyAction}
              onRejoin={() => void room.start({ rejoinId: activeServerSession.id })}
              onEnd={() => void room.endOpenSession(activeServerSession.id)}
            />
          )}
          {roomState === 'ended' && feedbackId && (
            <EndedBanner statusMsg={room.statusMsg} onViewFeedback={() => void loadFeedback(feedbackId)} />
          )}
          {!isInRoom && (
            <Lobby
              room={room}
              jobs={jobs.state}
              jobItems={jobItems}
              jobId={effectiveJobId}
              selectedJob={selectedJob}
              onJob={setJobId}
              depth={depth}
              onDepth={setDepth}
              language={language}
              onLanguage={setLanguage}
              consent={consent.state}
              agreed={agreed}
              onAgreed={setAgreed}
              onStart={startNew}
            />
          )}
          {isInRoom && <LiveStudio room={room} title={activeRoleTitle} />}
        </div>
      )}

      {tab === 'history' && (
        <HistoryPanel
          history={history.state}
          onRetry={history.reload}
          items={historyItems}
          hasMore={historyNext !== null}
          loadingOlder={loadingOlder}
          onLoadOlder={() => void loadOlder()}
          onOpen={(item) => void inspectHistorySession(item)}
          onDeleted={onDeleted}
          onError={room.setRoomError}
          onOpenRoom={() => setTab('room')}
        />
      )}

      {tab === 'feedback' && (
        <div className={w.stackMd}>
          {feedbackBusy && <Loading rows={6} />}
          {feedbackError != null && <ErrorPanel error={feedbackError} onRetry={() => feedbackId && void loadFeedback(feedbackId)} />}
          {!feedbackBusy && !feedback && feedbackId && (
            <Empty
              title={t('m6.sInt.feedbackReadyTitle')}
              body={t('m6.sInt.feedbackReadyBody')}
              action={
                <button type="button" className={w.btnEmerald} onClick={() => void loadFeedback(feedbackId)}>
                  <SparkleIcon width={15} height={15} />
                  {t('m6.sInt.feedbackLoadBtn')}
                </button>
              }
            />
          )}
          {!feedbackBusy && !feedback && !feedbackId && (
            <Empty
              title={t('m6.sInt.feedbackEmptyTitle')}
              body={t('m6.sInt.feedbackEmptyBody')}
              action={
                <button type="button" className={w.btnInk} onClick={() => setTab('history')}>
                  {t('m6.sInt.viewHistory')}
                </button>
              }
            />
          )}
          {feedback && (
            <FeedbackReport
              data={feedback}
              meta={feedbackMeta}
              onPracticeAgain={() => practiceAgain(feedbackMeta?.job_id ?? session?.job_id ?? effectiveJobId)}
            />
          )}
        </div>
      )}
    </div>
  );
}
