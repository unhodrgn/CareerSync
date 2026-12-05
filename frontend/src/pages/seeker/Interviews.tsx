import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { ParticipantKind, Room, RoomEvent, type RemoteParticipant, type RemoteTrack } from 'livekit-client';
import { api } from '@/api/client';
import { errorText } from '@/api/errors';
import { useApi } from '@/api/useApi';
import { aiConsentWithdrawn, consentPath, useAuth } from '@/auth/AuthContext';
import { AiMark } from '@/components/common/Ai';
import { AiNotice } from '@/components/common/AiNotice';
import { designStyles, EvidenceQuote, SegmentedTabPill, StatusPill, type PillTone } from '@/components/common/DesignBlocks';
import { formatDate } from '@/components/common/format';
import { ImportanceTag } from '@/components/common/Labels';
import { safeUrl } from '@/components/common/safeUrl';
import {
  AlertIcon,
  CheckIcon,
  ChevronDownIcon,
  ChevronUpIcon,
  ExternalIcon,
  MicIcon,
  MicOffIcon,
  RefreshIcon,
  ShieldLockIcon,
  SparkleIcon,
  TrashIcon,
  VideoIcon,
} from '@/components/common/icons';
import { Blocked, Empty, ErrorPanel, InlineError, Loading } from '@/components/common/States';
import { useConfirmFocus } from '@/components/common/useConfirmFocus';
import { t, type MessageKey } from '@/i18n';
import { paths } from '@/routes/paths';
import w from '@/styles/workspace.module.css';
import type { FeedbackOut, SessionOut, SessionSummaryOut } from '@/types/interview';

type InterviewTab = 'room' | 'history' | 'feedback';
const HISTORY_PAGE = 30;

const READY_ATTRIBUTE = 'cs_ready';
const AVATAR_IDENTITY = 'anam-avatar-agent';
const PUBLISH_ON_BEHALF = 'lk.publish_on_behalf';
const POLL_MS = 2000;
const AGENT_JOIN_TIMEOUT_MS = 20000;

const DEPTH_OPTIONS = [
  { value: 1 as const, titleKey: 'm6.sInt.depth1Title' as const, subKey: 'm6.sInt.depth1Sub' as const },
  { value: 2 as const, titleKey: 'm6.sInt.depth2Title' as const, subKey: 'm6.sInt.depth2Sub' as const },
  { value: 3 as const, titleKey: 'm6.sInt.depth3Title' as const, subKey: 'm6.sInt.depth3Sub' as const },
];

const TOPIC_TONE: Record<string, PillTone> = {
  demonstrated: 'emerald',
  partial: 'amber',
  not_shown: 'red',
  skipped: 'neutral',
  asked: 'blue',
  not_asked: 'neutral',
};

function isAvatarWorker(participant: RemoteParticipant): boolean {
  return participant.identity === AVATAR_IDENTITY || Boolean(participant.attributes?.[PUBLISH_ON_BEHALF]);
}

function topicLabel(tp: { criterion_name: string | null; kind: string; topic_id: string }): string {
  if (tp.criterion_name) return tp.criterion_name;
  const raw = tp.kind || tp.topic_id;
  return raw.replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase());
}

function formatElapsed(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function isActiveSessionStatus(status: string): boolean {
  return status === 'planning' || status === 'created' || status === 'live';
}

const SESSION_STATUS_KEY: Record<string, MessageKey> = {
  planning: 'm6.sInt.status.planning',
  created: 'm6.sInt.status.created',
  live: 'm6.sInt.status.live',
  completed: 'm6.sInt.status.completed',
  aborted: 'm6.sInt.status.aborted',
};

const TOPIC_STATUS_KEY: Record<string, MessageKey> = {
  demonstrated: 'm6.sInt.topicStatus.demonstrated',
  partial: 'm6.sInt.topicStatus.partial',
  not_shown: 'm6.sInt.topicStatus.not_shown',
  skipped: 'm6.sInt.topicStatus.skipped',
  asked: 'm6.sInt.topicStatus.asked',
  not_asked: 'm6.sInt.topicStatus.not_asked',
};

function sessionStatusLabel(status: string): string {
  const key = SESSION_STATUS_KEY[status];
  return key ? t(key) : status;
}

function topicStatusLabel(status: string): string {
  const key = TOPIC_STATUS_KEY[status];
  return key ? t(key) : status.replace(/_/g, ' ');
}

/**
 * Job Seeker AI Voice & Anam Avatar Interview Studio.
 * Follows interview_agent/devclient/app.js LiveKit rules (microphone-only publish, restricted mic subscribers,
 * local-only muted camera PiP, masked transcript polling, and D63 rubric feedback without scores/verdicts).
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

  const [tab, setTab] = useState<InterviewTab>('room');
  const [jobId, setJobId] = useState<number | null>(initialJobId);
  const [depth, setDepth] = useState<1 | 2 | 3>(2);
  const [agreed, setAgreed] = useState(false);
  const [termsOpen, setTermsOpen] = useState(false);

  const [session, setSession] = useState<SessionOut | null>(null);
  const [feedbackId, setFeedbackId] = useState<number | null>(null);
  const [feedback, setFeedback] = useState<FeedbackOut | null>(null);
  const [feedbackBusy, setFeedbackBusy] = useState(false);
  const [feedbackError, setFeedbackError] = useState<unknown>(null);

  const [roomState, setRoomState] = useState<'idle' | 'connecting' | 'live' | 'ended'>('idle');
  const [statusMsg, setStatusMsg] = useState(() => t('m6.sInt.statusReady'));
  const [roomError, setRoomError] = useState<string | null>(null);
  const [hasAvatarVideo, setHasAvatarVideo] = useState(false);
  const [hasLocalPreview, setHasLocalPreview] = useState(false);
  const [micMuted, setMicMuted] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [busyAction, setBusyAction] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const deleteFocus = useConfirmFocus<HTMLButtonElement, HTMLDivElement>(confirmDeleteId !== null);

  const avatarVideoRef = useRef<HTMLVideoElement | null>(null);
  const previewVideoRef = useRef<HTMLVideoElement | null>(null);
  const audioContainerRef = useRef<HTMLDivElement | null>(null);
  const transcriptEndRef = useRef<HTMLDivElement | null>(null);

  const roomRef = useRef<Room | null>(null);
  const previewStreamRef = useRef<MediaStream | null>(null);
  const pollRef = useRef<number | null>(null);
  const agentTimerRef = useRef<number | null>(null);
  const agentJoinedRef = useRef(false);
  const allowedAgentsRef = useRef<Set<string>>(new Set());
  const sessionIdRef = useRef<number | null>(null);

  const jobItems = jobs.state.status === 'ok' ? jobs.state.data.items : [];
  const effectiveJobId = jobId ?? jobItems[0]?.id ?? null;
  const selectedJob = jobItems.find((j) => j.id === effectiveJobId) ?? null;

  const stopPreview = useCallback(() => {
    if (previewStreamRef.current) {
      previewStreamRef.current.getTracks().forEach((tr) => tr.stop());
      previewStreamRef.current = null;
    }
    if (previewVideoRef.current) {
      previewVideoRef.current.srcObject = null;
    }
    setHasLocalPreview(false);
  }, []);

  const cleanupRoom = useCallback(() => {
    if (pollRef.current !== null) {
      window.clearInterval(pollRef.current);
      pollRef.current = null;
    }
    if (agentTimerRef.current !== null) {
      window.clearTimeout(agentTimerRef.current);
      agentTimerRef.current = null;
    }
    if (roomRef.current) {
      roomRef.current.disconnect();
      roomRef.current = null;
    }
    stopPreview();
    allowedAgentsRef.current.clear();
    agentJoinedRef.current = false;
    setHasAvatarVideo(false);
    setMicMuted(false);
  }, [stopPreview]);

  useEffect(() => {
    const onUnload = () => cleanupRoom();
    window.addEventListener('beforeunload', onUnload);
    return () => {
      window.removeEventListener('beforeunload', onUnload);
      cleanupRoom();
    };
  }, [cleanupRoom]);

  // Keep local camera preview attached across Lobby <-> Live Studio transitions
  useEffect(() => {
    if (hasLocalPreview && previewVideoRef.current && previewStreamRef.current) {
      previewVideoRef.current.srcObject = previewStreamRef.current;
    }
  }, [hasLocalPreview, roomState, tab]);

  // Live elapsed clock while interview is active
  useEffect(() => {
    if (roomState !== 'live') return;
    const timer = window.setInterval(() => setElapsedSec((prev) => prev + 1), 1000);
    return () => window.clearInterval(timer);
  }, [roomState]);

  // Auto-scroll live transcript to latest turn
  const turnCount = session?.turns.length ?? 0;
  useEffect(() => {
    if (turnCount > 0) {
      transcriptEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
  }, [turnCount]);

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

  const openPreview = async () => {
    if (previewStreamRef.current) {
      if (previewVideoRef.current) previewVideoRef.current.srcObject = previewStreamRef.current;
      setHasLocalPreview(true);
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) return;
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: true });
    } catch {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      } catch {
        return; // LiveKit setMicrophoneEnabled surfaces missing mic cleanly
      }
    }
    // Keep only local muted video preview; LiveKit publishes its own mic track cleanly
    stream.getAudioTracks().forEach((tr) => tr.stop());
    const video = stream.getVideoTracks();
    if (video.length > 0) {
      const localOnly = new MediaStream(video);
      previewStreamRef.current = localOnly;
      if (previewVideoRef.current) previewVideoRef.current.srcObject = localOnly;
      setHasLocalPreview(true);
    }
  };

  const togglePreview = async () => {
    if (hasLocalPreview) {
      stopPreview();
    } else {
      await openPreview();
    }
  };

  const pollSession = async (id: number) => {
    try {
      const detail = await api.interviewSession(id);
      setSession(detail);
      if (detail.status === 'completed' || detail.status === 'aborted') {
        cleanupRoom();
        setRoomState('ended');
        setFeedbackId(detail.id);
        setStatusMsg(t('m6.sInt.statusSessionFinished', { status: detail.status }));
        history.reload();
      }
    } catch (e) {
      setRoomError(errorText(e));
    }
  };

  const allowAgent = (room: Room, participant: RemoteParticipant) => {
    if (participant.kind !== ParticipantKind.AGENT || isAvatarWorker(participant)) return;
    allowedAgentsRef.current.add(participant.identity);
    room.localParticipant.setTrackSubscriptionPermissions(
      false,
      [...allowedAgentsRef.current].map((participantIdentity) => ({ participantIdentity, allowAll: true })),
    );
  };

  const connectRoom = async (sessionId: number) => {
    const join = await api.joinInterviewSession(sessionId);
    const room = new Room({ adaptiveStream: true });
    roomRef.current = room;

    const handleParticipantConnected = (participant: RemoteParticipant) => {
      allowAgent(room, participant);
      if (isAvatarWorker(participant)) {
        setStatusMsg(t('m6.sInt.statusAvatarJoined'));
        return;
      }
      if (participant.kind === ParticipantKind.AGENT || !participant.identity.startsWith('candidate-')) {
        agentJoinedRef.current = true;
        if (agentTimerRef.current !== null) {
          window.clearTimeout(agentTimerRef.current);
          agentTimerRef.current = null;
        }
        setRoomError(null);
        setStatusMsg(t('m6.sInt.statusAgentJoined'));
      }
    };

    const handleTrackSubscribed = (track: RemoteTrack, _pub: unknown, participant: RemoteParticipant) => {
      if (participant.kind !== ParticipantKind.AGENT) return;
      if (track.kind === 'video' && avatarVideoRef.current) {
        track.attach(avatarVideoRef.current);
        setHasAvatarVideo(true);
      } else if (track.kind === 'audio' && audioContainerRef.current) {
        const el = track.attach();
        audioContainerRef.current.append(el);
      }
    };

    const handleTrackUnsubscribed = (track: RemoteTrack) => {
      if (track.kind === 'video' && avatarVideoRef.current) {
        track.detach(avatarVideoRef.current);
        setHasAvatarVideo(false);
      } else if (track.kind === 'audio') {
        track.detach();
      }
    };

    room.on(RoomEvent.ParticipantConnected, handleParticipantConnected);
    room.on(RoomEvent.TrackSubscribed, handleTrackSubscribed);
    room.on(RoomEvent.TrackUnsubscribed, handleTrackUnsubscribed);
    room.on(RoomEvent.Disconnected, () => {
      stopPreview();
      allowedAgentsRef.current.clear();
      setHasAvatarVideo(false);
    });

    await room.connect(join.url, join.token);
    room.localParticipant.setTrackSubscriptionPermissions(false, []);
    room.remoteParticipants.forEach((p) => handleParticipantConnected(p));
    setStatusMsg(t('m6.sInt.statusConnected'));
    setRoomState('live');

    agentTimerRef.current = window.setTimeout(() => {
      if (!agentJoinedRef.current) {
        setRoomError(t('m6.sInt.statusAgentTimeout'));
      }
    }, AGENT_JOIN_TIMEOUT_MS);

    await room.localParticipant.setMicrophoneEnabled(true);
    await room.startAudio();
    await room.localParticipant.setAttributes({ [READY_ATTRIBUTE]: '1' });

    pollRef.current = window.setInterval(() => {
      void pollSession(sessionId);
    }, POLL_MS);
  };

  const startInterview = async (rejoinId?: number) => {
    if (!rejoinId && (!effectiveJobId || consent.state.status !== 'ok' || !agreed)) return;
    setBusyAction(true);
    setRoomError(null);
    setElapsedSec(0);
    setRoomState('connecting');
    setStatusMsg(t('m6.sInt.statusCreating'));
    let createdOrRejoined = false;
    try {
      await openPreview();
      let activeId = rejoinId ?? null;
      if (!activeId && effectiveJobId && consent.state.status === 'ok') {
        const created = await api.createInterviewSession(effectiveJobId, {
          consent_transcript: true,
          consent_version: consent.state.data.version,
          depth,
        });
        createdOrRejoined = true;
        setSession(created.session);
        activeId = created.session.id;
      } else if (activeId) {
        createdOrRejoined = true;
        setSession(await api.interviewSession(activeId));
      }
      if (!activeId) throw new Error('Unable to resolve interview session ID');
      sessionIdRef.current = activeId;
      await connectRoom(activeId);
      history.reload();
    } catch (e) {
      cleanupRoom();
      setRoomState('idle');
      setRoomError(errorText(e));
      if (createdOrRejoined) history.reload();
    } finally {
      setBusyAction(false);
    }
  };

  const endBannerSession = async (sessionId: number) => {
    setBusyAction(true);
    setRoomError(null);
    try {
      const updated = await api.endInterviewSession(sessionId);
      setSession(updated);
      setFeedbackId(updated.id);
      history.reload();
    } catch (e) {
      setRoomError(errorText(e));
    } finally {
      setBusyAction(false);
    }
  };

  const endInterview = async () => {
    const id = sessionIdRef.current ?? session?.id;
    if (!id) return;
    setBusyAction(true);
    try {
      const updated = await api.endInterviewSession(id);
      setSession(updated);
      setFeedbackId(updated.id);
    } catch (e) {
      setRoomError(errorText(e));
    } finally {
      cleanupRoom();
      setRoomState('ended');
      setStatusMsg(t('m6.sInt.statusEnded'));
      history.reload();
      setBusyAction(false);
    }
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
      setSession(detail);
      setFeedbackId(detail.id);
      const active = isActiveSessionStatus(detail.status);
      setTab(active ? 'room' : 'feedback');
      if (!active) void loadFeedback(detail.id);
    } catch (e) {
      setRoomError(errorText(e));
    }
  };

  const toggleMic = async () => {
    const room = roomRef.current;
    if (!room) return;
    const nextMuted = !micMuted;
    try {
      await room.localParticipant.setMicrophoneEnabled(!nextMuted);
      setMicMuted(nextMuted);
    } catch (e) {
      setRoomError(errorText(e));
    }
  };

  const removeHistory = async (id: number) => {
    setDeleteBusy(true);
    try {
      await api.deleteInterviewSession(id);
      if (feedbackId === id) {
        setFeedbackId(null);
        setFeedback(null);
      }
      setConfirmDeleteId(null);
      history.reload();
    } catch (e) {
      setRoomError(errorText(e));
    } finally {
      setDeleteBusy(false);
    }
  };

  const activeServerSession = history.state.status === 'ok' ? history.state.data.active : null;
  const isInRoom = roomState === 'connecting' || roomState === 'live';

  const coveredTopics = session ? session.topics.filter((tp) => tp.status !== 'not_asked').length : 0;
  const totalTopics = session?.topics.length ?? 0;
  const topicPct = totalTopics > 0 ? Math.round((coveredTopics / totalTopics) * 100) : 0;

  const activeRoleTitle =
    session?.job_title ?? (selectedJob ? `${selectedJob.title} · ${selectedJob.company_name}` : t('m6.sInt.studioTitle'));

  const feedbackMeta = history.state.status === 'ok' && feedbackId ? (historyItems.find((it) => it.id === feedbackId) ?? null) : null;

  const practiceAgain = (targetJobId?: number | null) => {
    if (targetJobId) setJobId(targetJobId);
    setRoomState('idle');
    setStatusMsg(t('m6.sInt.statusReady'));
    setTab('room');
  };

  return (
    <div className={w.page}>
      <div className={w.rowBetween} style={{ gap: 12 }}>
        <div className={designStyles.segmented} role="tablist" aria-label={t('page.seeker.interviews.title')}>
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
              className={designStyles.segBtn}
              data-active={tab === key}
              onClick={() => setTab(key)}
            >
              {tab === key && <SegmentedTabPill layoutId="seeker-interviews-tabs" />}
              <span className={designStyles.segLabel}>
                {key === 'room' && isInRoom && (
                  <span
                    aria-hidden="true"
                    style={{
                      width: 7,
                      height: 7,
                      borderRadius: '50%',
                      background: 'var(--ds-emerald)',
                      display: 'inline-block',
                    }}
                  />
                )}
                {label}
              </span>
            </button>
          ))}
        </div>

        {isInRoom && tab !== 'room' && (
          <button
            type="button"
            className={w.pillMetaTag}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 6, border: 0, cursor: 'pointer' }}
            onClick={() => setTab('room')}
          >
            <span className={w.liveDot} />
            {roomState === 'live' ? `${t('m6.sInt.liveBadge')} · ${formatElapsed(elapsedSec)}` : t('m6.sInt.connectingBadge')}
          </button>
        )}
      </div>

      {/* Hidden container for remote WebRTC audio tracks */}
      <div ref={audioContainerRef} style={{ display: 'none' }} aria-hidden="true" />

      {tab === 'room' && (
        <div className={w.stackMd}>
          {/* Active session recovery banner */}
          {activeServerSession && roomState === 'idle' && (
            <div
              className={w.card}
              style={{
                padding: '14px 18px',
                background: 'var(--ds-accent-wash)',
                borderColor: 'var(--ds-ai-line)',
                display: 'flex',
                flexWrap: 'wrap',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 12,
              }}
            >
              <div>
                <strong style={{ fontSize: 14.5 }}>{t('m6.sInt.activeBannerTitle')}</strong>
                <p style={{ margin: '2px 0 0', fontSize: 13, color: 'var(--ds-ink-2)' }}>
                  {activeServerSession.job_title ?? t('m6.sInt.jobFallback', { id: activeServerSession.job_id })} ·{' '}
                  {formatDate(activeServerSession.created_at)}
                </p>
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                {activeServerSession.joinable && (
                  <button
                    type="button"
                    className={w.btnEmerald}
                    disabled={busyAction}
                    onClick={() => void startInterview(activeServerSession.id)}
                  >
                    {t('m6.sInt.rejoin')}
                  </button>
                )}
                <button
                  type="button"
                  className={w.btnSecondary}
                  disabled={busyAction}
                  onClick={() => void endBannerSession(activeServerSession.id)}
                >
                  {t('m6.sInt.endBtn')}
                </button>
              </div>
            </div>
          )}

          {/* Post-session completion banner */}
          {roomState === 'ended' && feedbackId && (
            <div
              className={w.card}
              style={{
                padding: '14px 18px',
                background: 'var(--ds-emerald-soft)',
                borderColor: 'var(--ds-ai-line)',
                display: 'flex',
                flexWrap: 'wrap',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 12,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <span
                  style={{
                    width: 32,
                    height: 32,
                    borderRadius: '50%',
                    background: 'var(--ds-emerald)',
                    color: '#fff',
                    display: 'grid',
                    placeItems: 'center',
                    flex: 'none',
                  }}
                >
                  <CheckIcon width={16} height={16} />
                </span>
                <div>
                  <strong style={{ fontSize: 14.5, color: 'var(--ds-match-from)' }}>{t('m6.sInt.sessionEndedBanner')}</strong>
                  <p style={{ margin: '2px 0 0', fontSize: 12.5, color: 'var(--ds-ink-2)' }}>{statusMsg}</p>
                </div>
              </div>
              <button type="button" className={w.btnInk} onClick={() => void loadFeedback(feedbackId)}>
                <SparkleIcon width={14} height={14} />
                {t('m6.sInt.viewFeedback')}
              </button>
            </div>
          )}

          {/* PRE-CALL LOBBY (when idle or ended) */}
          {!isInRoom && (
            <div className={w.interviewLobby}>
              {/* Left: Dark Studio Camera / Mic Preview Stage */}
              <section className={w.lobbyStage}>
                <div className={w.studioTopBar}>
                  <span className={w.livePill}>
                    <SparkleIcon width={12} height={12} style={{ color: 'var(--ds-emerald)' }} />
                    {t('m6.sInt.studioTitle')}
                  </span>
                  <button type="button" className={w.studioGhostBtn} onClick={() => void togglePreview()}>
                    <VideoIcon width={13} height={13} />
                    {hasLocalPreview ? t('m6.sInt.stopCamera') : t('m6.sInt.testCamera')}
                  </button>
                </div>

                {hasLocalPreview ? (
                  <video
                    ref={previewVideoRef}
                    muted
                    autoPlay
                    playsInline
                    style={{
                      position: 'absolute',
                      inset: 0,
                      width: '100%',
                      height: '100%',
                      objectFit: 'cover',
                      transform: 'scaleX(-1)',
                    }}
                  />
                ) : (
                  <div
                    style={{
                      position: 'relative',
                      zIndex: 1,
                      textAlign: 'center',
                      padding: '20px 28px',
                      display: 'grid',
                      gap: 12,
                      justifyItems: 'center',
                      maxWidth: 380,
                      margin: 'auto',
                    }}
                  >
                    <div
                      style={{
                        width: 68,
                        height: 68,
                        borderRadius: '50%',
                        background: 'rgb(25 195 141 / 0.16)',
                        border: '1px solid rgb(25 195 141 / 0.32)',
                        display: 'grid',
                        placeItems: 'center',
                        color: 'var(--ds-emerald)',
                      }}
                    >
                      <MicIcon width={28} height={28} />
                    </div>
                    <div style={{ display: 'grid', gap: 4 }}>
                      <strong style={{ fontSize: 17, fontWeight: 700, letterSpacing: '-0.01em' }}>
                        {selectedJob ? selectedJob.title : t('m6.sInt.studioTitle')}
                      </strong>
                      {selectedJob && (
                        <span style={{ fontSize: 13, color: 'var(--ds-on-match-muted)' }}>
                          {selectedJob.company_name} · {selectedJob.location}
                        </span>
                      )}
                    </div>
                    <p style={{ margin: 0, fontSize: 12.5, color: 'var(--ds-on-match-muted)', lineHeight: 1.55 }}>{statusMsg}</p>
                  </div>
                )}

                <div
                  className={w.studioTopBar}
                  style={{
                    background: 'linear-gradient(0deg, rgb(0 0 0 / 0.56) 0%, transparent 100%)',
                    fontSize: 12,
                    color: 'rgb(255 255 255 / 0.78)',
                  }}
                >
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                    <ShieldLockIcon width={13} height={13} style={{ color: 'var(--ds-emerald)' }} />
                    {t('m6.sInt.cameraLocalNote')}
                  </span>
                </div>
              </section>

              {/* Right: Configuration Card */}
              <section className={w.card} style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 18 }}>
                <div style={{ display: 'grid', gap: 16 }}>
                  <div>
                    <h2 style={{ margin: 0, fontSize: 18, fontWeight: 700, letterSpacing: '-0.015em' }}>{t('m6.sInt.lobbyHeading')}</h2>
                    <p style={{ margin: '4px 0 0', fontSize: 13, color: 'var(--ds-muted)', lineHeight: 1.5 }}>{t('m6.sInt.lobbyDesc')}</p>
                  </div>

                  {/* Role Selector */}
                  <div className={w.filterField}>
                    <label htmlFor="interview-role-select" className={w.filterLabel}>
                      {t('m6.sInt.roleLabel')}
                    </label>
                    {jobs.state.status === 'loading' ? (
                      <Loading rows={1} panel={false} />
                    ) : (
                      <select
                        id="interview-role-select"
                        className={w.jobSelect}
                        style={{ width: '100%' }}
                        value={effectiveJobId ?? ''}
                        onChange={(e) => setJobId(Number(e.target.value))}
                      >
                        {jobItems.map((j) => (
                          <option key={j.id} value={j.id}>
                            {j.title} — {j.company_name}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>

                  {/* Depth Cards */}
                  <div className={w.filterField}>
                    <span className={w.filterLabel}>{t('m6.sInt.depthLabel')}</span>
                    <div className={w.depthGrid}>
                      {DEPTH_OPTIONS.map((opt) => (
                        <button
                          key={opt.value}
                          type="button"
                          className={w.depthCard}
                          data-active={depth === opt.value}
                          aria-pressed={depth === opt.value}
                          onClick={() => setDepth(opt.value)}
                        >
                          <span className={w.depthCardTitle}>{t(opt.titleKey)}</span>
                          <span className={w.depthCardSub}>{t(opt.subKey)}</span>
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Compact Collapsible Consent */}
                  {consent.state.status === 'ok' && (
                    <div
                      style={{
                        background: 'var(--ds-sunken)',
                        borderRadius: 14,
                        padding: '12px 14px',
                        border: '1px solid var(--ds-line)',
                        display: 'grid',
                        gap: 8,
                      }}
                    >
                      <label
                        style={{
                          display: 'flex',
                          alignItems: 'flex-start',
                          gap: 9,
                          fontSize: 13,
                          fontWeight: 600,
                          lineHeight: 1.45,
                          cursor: 'pointer',
                        }}
                      >
                        <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} style={{ marginTop: 2 }} />
                        <span>{t('m6.sInt.agreeLabel')}</span>
                      </label>

                      <button
                        type="button"
                        onClick={() => setTermsOpen((v) => !v)}
                        style={{
                          justifySelf: 'start',
                          border: 0,
                          background: 'transparent',
                          padding: 0,
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 4,
                          fontSize: 12,
                          fontWeight: 600,
                          color: 'var(--ds-muted)',
                          cursor: 'pointer',
                        }}
                      >
                        {termsOpen ? <ChevronUpIcon width={13} height={13} /> : <ChevronDownIcon width={13} height={13} />}
                        {termsOpen ? t('m6.sInt.hideTerms') : `${t('m6.sInt.viewTerms')} (v${consent.state.data.version})`}
                      </button>

                      {termsOpen && (
                        <ul
                          style={{
                            margin: 0,
                            paddingLeft: 18,
                            fontSize: 12,
                            color: 'var(--ds-ink-2)',
                            display: 'grid',
                            gap: 4,
                            lineHeight: 1.5,
                          }}
                        >
                          {consent.state.data.items.map((it) => (
                            <li key={it.key}>{it.text}</li>
                          ))}
                        </ul>
                      )}
                    </div>
                  )}
                </div>

                <div style={{ display: 'grid', gap: 10 }}>
                  {roomError && <InlineError>{roomError}</InlineError>}
                  <button
                    type="button"
                    className={w.btnEmerald}
                    style={{ width: '100%', minHeight: 44, fontSize: 14.5 }}
                    disabled={!effectiveJobId || !agreed || busyAction || consent.state.status !== 'ok'}
                    onClick={() => void startInterview()}
                  >
                    <VideoIcon width={16} height={16} />
                    {t('m6.sInt.startBtn')}
                  </button>
                </div>
              </section>
            </div>
          )}

          {/* LIVE STUDIO (when connecting or live) */}
          {isInRoom && (
            <div className={w.interviewGrid}>
              {/* Avatar Video Stage */}
              <section className={w.studioCard} style={{ minHeight: 520 }}>
                <div className={w.studioStage} style={{ minHeight: 456 }}>
                  <div className={w.studioOverlayTop}>
                    <span className={w.livePill}>
                      <span className={w.liveDot} />
                      {roomState === 'live' ? `${t('m6.sInt.liveBadge')} · ${formatElapsed(elapsedSec)}` : t('m6.sInt.connectingBadge')}
                    </span>
                    <span
                      className={w.livePill}
                      style={{
                        fontWeight: 500,
                        letterSpacing: 0,
                        maxWidth: '60%',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {activeRoleTitle}
                    </span>
                  </div>

                  <video
                    ref={avatarVideoRef}
                    autoPlay
                    playsInline
                    style={{
                      width: '100%',
                      height: '100%',
                      maxHeight: 460,
                      objectFit: 'cover',
                      display: hasAvatarVideo ? 'block' : 'none',
                    }}
                  />
                  {!hasAvatarVideo && (
                    <div style={{ textAlign: 'center', padding: 28, display: 'grid', gap: 12, justifyItems: 'center', maxWidth: 400 }}>
                      <div
                        style={{
                          width: 64,
                          height: 64,
                          borderRadius: '50%',
                          background: 'rgb(25 195 141 / 0.16)',
                          border: '1px solid rgb(25 195 141 / 0.35)',
                          display: 'grid',
                          placeItems: 'center',
                          color: 'var(--ds-emerald)',
                        }}
                      >
                        <MicIcon width={28} height={28} />
                      </div>
                      <strong style={{ fontSize: 16 }}>{t('m6.sInt.studioTitle')}</strong>
                      <p style={{ margin: 0, fontSize: 13, color: 'var(--ds-on-match-muted)', lineHeight: 1.55 }}>{statusMsg}</p>
                    </div>
                  )}

                  {/* Local-only muted camera PiP */}
                  <video
                    ref={previewVideoRef}
                    muted
                    autoPlay
                    playsInline
                    style={{
                      position: 'absolute',
                      right: 14,
                      bottom: 14,
                      width: 152,
                      height: 108,
                      objectFit: 'cover',
                      transform: 'scaleX(-1)',
                      borderRadius: 14,
                      border: '1.5px solid rgb(255 255 255 / 0.28)',
                      background: 'var(--ds-dark-card-soft)',
                      boxShadow: '0 8px 24px rgb(0 0 0 / 0.35)',
                      display: hasLocalPreview ? 'block' : 'none',
                    }}
                  />
                </div>

                <div className={w.studioControls}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, color: 'var(--ds-ai-on-dark)' }}>
                    <span
                      style={{
                        width: 8,
                        height: 8,
                        borderRadius: '50%',
                        background: roomState === 'live' ? (micMuted ? 'var(--color-gap)' : 'var(--ds-emerald)') : 'var(--ds-muted)',
                      }}
                    />
                    {roomState === 'live' ? (micMuted ? t('m6.sInt.micMuted') : t('m6.sInt.micLive')) : t('m6.sInt.micOff')}
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
                    <button type="button" className={w.studioGhostBtn} onClick={() => void togglePreview()}>
                      <VideoIcon width={13} height={13} />
                      {hasLocalPreview ? t('m6.sInt.stopCamera') : t('m6.sInt.testCamera')}
                    </button>
                    {roomState === 'live' && (
                      <button type="button" className={w.studioGhostBtn} aria-pressed={micMuted} onClick={() => void toggleMic()}>
                        {micMuted ? <MicOffIcon width={13} height={13} /> : <MicIcon width={13} height={13} />}
                        {micMuted ? t('m6.sInt.unmuteMic') : t('m6.sInt.muteMic')}
                      </button>
                    )}
                    <button type="button" className={`${w.btnDanger} ${w.btnSm}`} disabled={busyAction} onClick={() => void endInterview()}>
                      {t('m6.sInt.endBtn')}
                    </button>
                  </div>
                </div>
                {roomError && (
                  <div style={{ padding: '0 16px 12px' }}>
                    <InlineError>{roomError}</InlineError>
                  </div>
                )}
              </section>

              {/* Topics Progress + Auto-scrolling Masked Transcript */}
              <aside className={w.transcriptPane}>
                <div className={w.transcriptHead}>
                  <div className={w.rowBetween}>
                    <h2 style={{ margin: 0, fontSize: 15.5, fontWeight: 700 }}>{t('m6.sInt.topicsTitle')}</h2>
                    {session && (
                      <StatusPill tone={isActiveSessionStatus(session.status) ? 'emerald' : 'neutral'}>
                        {sessionStatusLabel(session.status)}
                      </StatusPill>
                    )}
                  </div>

                  {totalTopics > 0 && (
                    <div style={{ display: 'grid', gap: 6 }}>
                      <div className={w.rowBetween} style={{ fontSize: 12, color: 'var(--ds-muted)' }}>
                        <span>{t('m6.sInt.topicProgress', { done: coveredTopics, total: totalTopics })}</span>
                        <span style={{ fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>{topicPct}%</span>
                      </div>
                      <div className={w.topicProgressTrack}>
                        <div className={w.topicProgressFill} style={{ width: `${topicPct}%` }} />
                      </div>
                      <div className={w.chipRow} style={{ marginTop: 2 }}>
                        {session!.topics.map((tp) => (
                          <StatusPill key={tp.topic_id} tone={TOPIC_TONE[tp.status] ?? 'neutral'}>
                            {topicLabel(tp)}
                          </StatusPill>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                <div className={w.transcriptScroll}>
                  {!session || session.turns.length === 0 ? (
                    <p style={{ margin: 0, fontSize: 13, color: 'var(--ds-muted)', lineHeight: 1.55 }}>{t('m6.sInt.transcriptEmpty')}</p>
                  ) : (
                    <ul className={w.transcriptList}>
                      {session.turns.map((turn) => {
                        const isAgent = turn.role === 'agent';
                        return (
                          <li key={turn.seq} className={isAgent ? w.transcriptAgent : w.transcriptUser}>
                            <strong
                              style={{
                                display: 'block',
                                fontSize: 11.5,
                                color: isAgent ? 'var(--ds-muted)' : 'var(--ds-match-from)',
                                marginBottom: 3,
                              }}
                            >
                              {isAgent ? t('m6.sInt.roleAgent') : t('m6.sInt.roleYou')}
                            </strong>
                            {turn.text}
                          </li>
                        );
                      })}
                    </ul>
                  )}
                  <div ref={transcriptEndRef} />
                </div>
              </aside>
            </div>
          )}
        </div>
      )}

      {tab === 'history' && (
        <section className={w.tableCard}>
          {history.state.status === 'loading' && <Loading rows={5} />}
          {history.state.status === 'error' && <ErrorPanel error={history.state.error} onRetry={history.reload} />}
          {history.state.status === 'ok' && (
            <>
              {confirmDeleteId !== null && (
                <div
                  ref={deleteFocus.regionRef}
                  tabIndex={-1}
                  role="group"
                  aria-label={t('m6.sInt.deleteConfirmTitle')}
                  style={{
                    padding: 14,
                    borderRadius: 14,
                    border: '1px solid var(--color-danger-line)',
                    background: 'var(--color-danger-soft)',
                    display: 'flex',
                    flexWrap: 'wrap',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: 12,
                  }}
                >
                  <div>
                    <strong style={{ fontSize: 14, color: 'var(--color-danger)' }}>{t('m6.sInt.deleteConfirmTitle')}</strong>
                    <p style={{ margin: '2px 0 0', fontSize: 12.5, color: 'var(--ds-ink-2)' }}>{t('m6.sInt.deleteConfirmBody')}</p>
                  </div>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <button
                      type="button"
                      className={`${w.btnDanger} ${w.btnSm}`}
                      disabled={deleteBusy}
                      onClick={() => void removeHistory(confirmDeleteId)}
                    >
                      {t('m6.sInt.deleteConfirmDo')}
                    </button>
                    <button
                      type="button"
                      className={`${w.btnOutline} ${w.btnSm}`}
                      disabled={deleteBusy}
                      onClick={() => setConfirmDeleteId(null)}
                    >
                      {t('common.cancel')}
                    </button>
                  </div>
                </div>
              )}
              {historyItems.length === 0 ? (
                <Empty
                  title={t('m6.sInt.historyEmptyTitle')}
                  body={t('m6.sInt.historyEmptyBody')}
                  action={
                    <button type="button" className={w.btnInk} onClick={() => setTab('room')}>
                      {t('m6.sInt.openRoom')}
                    </button>
                  }
                />
              ) : (
                <div className={w.tableWrap}>
                  <table className={`${w.dataTable} ${w.responsiveTable}`}>
                    <thead>
                      <tr>
                        <th>{t('m6.sInt.colRole')}</th>
                        <th>{t('m6.sInt.colDate')}</th>
                        <th>{t('m6.sInt.colStatus')}</th>
                        <th>{t('m6.sInt.colFeedback')}</th>
                        <th />
                      </tr>
                    </thead>
                    <tbody>
                      {historyItems.map((item) => (
                        <tr key={item.id}>
                          <td data-label={t('m6.sInt.colRole')}>
                            <div style={{ fontWeight: 600 }}>{item.job_title ?? t('m6.sInt.jobFallback', { id: item.job_id })}</div>
                          </td>
                          <td data-label={t('m6.sInt.colDate')}>{formatDate(item.created_at)}</td>
                          <td data-label={t('m6.sInt.colStatus')}>
                            <StatusPill tone={item.status === 'completed' ? 'emerald' : item.joinable ? 'blue' : 'neutral'}>
                              {sessionStatusLabel(item.status)}
                            </StatusPill>
                          </td>
                          <td data-label={t('m6.sInt.colFeedback')}>
                            {item.feedback_status === 'ready' ? (
                              <CheckIcon width={15} height={15} style={{ color: 'var(--ds-emerald-text)' }} />
                            ) : (
                              '—'
                            )}
                          </td>
                          <td style={{ textAlign: 'right' }}>
                            <div style={{ display: 'inline-flex', gap: 6 }}>
                              <button
                                type="button"
                                className={`${item.joinable ? w.btnEmeraldSoft : w.btnOutline} ${w.btnSm}`}
                                onClick={() => void inspectHistorySession(item)}
                              >
                                {item.joinable ? t('m6.sInt.openRoom') : t('m6.sInt.tabFeedback')}
                              </button>
                              <button
                                ref={confirmDeleteId === item.id ? deleteFocus.triggerRef : undefined}
                                type="button"
                                className={`${w.btnOutline} ${w.btnIcon}`}
                                aria-label={t('m6.sInt.deleteLabel')}
                                onClick={() => setConfirmDeleteId(item.id)}
                              >
                                <TrashIcon width={14} height={14} />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {historyNext !== null && (
                    <div style={{ display: 'flex', justifyContent: 'center', marginTop: 12 }}>
                      <button
                        type="button"
                        className={`${w.btnOutline} ${w.btnSm}`}
                        disabled={loadingOlder}
                        onClick={() => void loadOlder()}
                      >
                        {t('common.loadMore')}
                      </button>
                    </div>
                  )}
                </div>
              )}
              <footer className={w.dashFootnote}>
                <AiNotice notice={history.state.data.notice} />
              </footer>
            </>
          )}
        </section>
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
            <FeedbackReportView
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

function FeedbackReportView({
  data,
  meta,
  onPracticeAgain,
}: {
  data: FeedbackOut;
  meta: SessionSummaryOut | null;
  onPracticeAgain: () => void;
}) {
  const { report } = data;
  const demonstratedCount = report.topics.filter((tp) => tp.status === 'demonstrated').length;
  const partialCount = report.topics.filter((tp) => tp.status === 'partial').length;
  const needsWorkCount = report.topics.filter((tp) => tp.status === 'not_shown' || tp.status === 'skipped').length;

  return (
    <div className={w.stackMd}>
      {(data.limited || !data.final) && (
        <div
          role="status"
          style={{
            padding: '12px 16px',
            borderRadius: 14,
            background: 'var(--color-gap-soft)',
            border: '1px solid var(--color-gap-line)',
            fontSize: 13,
            color: 'var(--ds-ink-2)',
            display: 'grid',
            gap: 4,
          }}
        >
          {!data.final && <strong>{t('m6.sInt.provisionalBanner')}</strong>}
          {data.limited && <span>{t('m6.sInt.limitedBanner')}</span>}
        </div>
      )}

      {/* Summary Header + 3 Factual Topic Coverage Stats (no scores/verdicts per D63) */}
      <section className={w.feedbackHero}>
        <div className={w.rowBetween} style={{ gap: 12 }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
              <AiMark size="sm" />
              <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--ds-muted)' }}>{t('m6.sInt.reportTitle')}</span>
            </div>
            <h2 style={{ margin: 0, fontSize: 20, fontWeight: 700, letterSpacing: '-0.02em' }}>
              {meta?.job_title ?? t('m6.sInt.topicCoverage')}
            </h2>
            <p style={{ margin: '3px 0 0', fontSize: 12.5, color: 'var(--ds-muted)' }}>
              {meta ? `${formatDate(meta.created_at)} · ${report.rubric_notice}` : report.rubric_notice}
            </p>
          </div>
          <div className={w.headActions}>
            <button type="button" className={w.btnInk} onClick={onPracticeAgain}>
              <RefreshIcon width={14} height={14} />
              {t('m6.sInt.practiceAgain')}
            </button>
            <Link to={paths.seeker.jobs} className={w.btnOutline}>
              {t('m6.sInt.backToJobs')}
            </Link>
          </div>
        </div>

        <div className={w.feedbackStatGrid}>
          <div className={w.feedbackStat}>
            <span className={w.feedbackStatVal} style={{ color: 'var(--ds-emerald-text)' }}>
              {demonstratedCount}
            </span>
            <span className={w.feedbackStatLabel}>{t('m6.sInt.statDemonstrated')}</span>
          </div>
          <div className={w.feedbackStat}>
            <span className={w.feedbackStatVal} style={{ color: 'var(--color-gap)' }}>
              {partialCount}
            </span>
            <span className={w.feedbackStatLabel}>{t('m6.sInt.statPartial')}</span>
          </div>
          <div className={w.feedbackStat}>
            <span className={w.feedbackStatVal} style={{ color: needsWorkCount > 0 ? 'var(--color-danger)' : 'var(--ds-muted)' }}>
              {needsWorkCount}
            </span>
            <span className={w.feedbackStatLabel}>{t('m6.sInt.statNeedsWork')}</span>
          </div>
        </div>

        {report.topics.length > 0 && (
          <div style={{ display: 'grid', gap: 8, paddingTop: 12, borderTop: '1px solid var(--ds-line-soft)' }}>
            <span style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--ds-ink-2)' }}>{t('m6.sInt.topicCoverage')}</span>
            <div className={w.chipRow}>
              {report.topics.map((tp) => (
                <StatusPill key={tp.topic_id} tone={TOPIC_TONE[tp.status] ?? 'neutral'}>
                  {tp.name} · {topicStatusLabel(tp.status)}
                </StatusPill>
              ))}
            </div>
          </div>
        )}
      </section>

      <div className={w.autoGridLg}>
        <section className={w.card} style={{ display: 'grid', gap: 14, alignContent: 'start' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span
              style={{
                width: 26,
                height: 26,
                borderRadius: '50%',
                background: 'var(--ds-emerald-soft)',
                color: 'var(--ds-emerald-text)',
                display: 'grid',
                placeItems: 'center',
              }}
            >
              <CheckIcon width={14} height={14} />
            </span>
            <h2 style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>{t('m6.sInt.strengths')}</h2>
          </div>
          {report.strengths.length === 0 ? (
            <p style={{ margin: 0, fontSize: 13, color: 'var(--ds-muted)' }}>{t('m6.sInt.noStrengths')}</p>
          ) : (
            <div style={{ display: 'grid', gap: 12 }}>
              {report.strengths.map((st, idx) => (
                <div
                  key={`${st.topic_id}-${idx}`}
                  style={{
                    display: 'grid',
                    gap: 8,
                    paddingBottom: idx === report.strengths.length - 1 ? 0 : 12,
                    borderBottom: idx === report.strengths.length - 1 ? 'none' : '1px solid var(--ds-line-soft)',
                  }}
                >
                  <p style={{ margin: 0, fontSize: 13.5, fontWeight: 600, lineHeight: 1.5 }}>{st.text}</p>
                  {st.quotes.map((q, qi) => (
                    <EvidenceQuote key={qi} quote={q} />
                  ))}
                </div>
              ))}
            </div>
          )}
        </section>

        <section className={w.card} style={{ display: 'grid', gap: 14, alignContent: 'start' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span
              style={{
                width: 26,
                height: 26,
                borderRadius: '50%',
                background: 'var(--color-gap-soft)',
                color: 'var(--color-gap)',
                display: 'grid',
                placeItems: 'center',
              }}
            >
              <AlertIcon width={14} height={14} />
            </span>
            <h2 style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>{t('m6.sInt.gaps')}</h2>
          </div>
          {report.gaps.length === 0 && report.improvements.length === 0 ? (
            <p style={{ margin: 0, fontSize: 13, color: 'var(--ds-muted)' }}>{t('m6.sInt.noGaps')}</p>
          ) : (
            <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13.5, display: 'grid', gap: 8, lineHeight: 1.55 }}>
              {report.gaps.map((g, idx) => (
                <li key={`${g.topic_id}-${idx}`}>{g.text}</li>
              ))}
              {report.improvements.map((imp, idx) => (
                <li key={`imp-${idx}`} style={{ color: 'var(--ds-ink-2)' }}>
                  {imp}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {(report.practice_questions.length > 0 || report.resources.length > 0) && (
        <div className={w.autoGridLg}>
          {report.practice_questions.length > 0 && (
            <section className={w.card} style={{ display: 'grid', gap: 10, alignContent: 'start' }}>
              <h2 style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>{t('m6.sInt.practiceQuestions')}</h2>
              <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13.5, display: 'grid', gap: 8, lineHeight: 1.55 }}>
                {report.practice_questions.map((pq, idx) => (
                  <li key={`${pq.topic_id}-${idx}`}>{pq.question}</li>
                ))}
              </ul>
            </section>
          )}
          {report.resources.length > 0 && (
            <section className={w.card} style={{ display: 'grid', gap: 10, alignContent: 'start' }}>
              <h2 style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>{t('m6.sInt.resources')}</h2>
              <ul style={{ margin: 0, padding: 0, listStyle: 'none', display: 'grid', gap: 8 }}>
                {report.resources.map((res, idx) => (
                  <li key={`${res.topic_id}-${idx}`}>
                    <a
                      href={safeUrl(res.url)}
                      target="_blank"
                      rel="noreferrer noopener"
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 6,
                        fontSize: 13.5,
                        fontWeight: 600,
                        color: 'var(--ds-blue-text)',
                        textDecoration: 'none',
                      }}
                    >
                      {res.title} ({res.skill}) <ExternalIcon width={13} height={13} />
                    </a>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      )}

      {(report.uncovered.length > 0 || report.notes.length > 0) && (
        <div className={w.autoGridLg}>
          {report.uncovered.length > 0 && (
            <section className={w.card} style={{ display: 'grid', gap: 10, alignContent: 'start' }}>
              <h2 style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>{t('m6.sInt.uncoveredTitle')}</h2>
              <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13.5, display: 'grid', gap: 6, lineHeight: 1.5 }}>
                {report.uncovered.map((u) => (
                  <li key={u.topic_id}>
                    <strong>{u.name}</strong>{' '}
                    {(u.importance === 'core' || u.importance === 'important' || u.importance === 'general') && (
                      <ImportanceTag level={u.importance} />
                    )}{' '}
                    — {u.reason}
                  </li>
                ))}
              </ul>
            </section>
          )}
          {report.notes.length > 0 && (
            <section className={w.card} style={{ display: 'grid', gap: 10, alignContent: 'start' }}>
              <h2 style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>{t('m6.sInt.notesTitle')}</h2>
              <ul
                style={{ margin: 0, paddingLeft: 18, fontSize: 13.5, display: 'grid', gap: 6, lineHeight: 1.5, color: 'var(--ds-ink-2)' }}
              >
                {report.notes.map((note, idx) => (
                  <li key={idx}>{note}</li>
                ))}
              </ul>
            </section>
          )}
        </div>
      )}

      <footer className={w.dashFootnote}>
        <AiNotice notice={data.notice} method={report.method} />
      </footer>
    </div>
  );
}
