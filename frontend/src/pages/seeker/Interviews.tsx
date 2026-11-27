import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { ParticipantKind, Room, RoomEvent, type RemoteParticipant, type RemoteTrack } from 'livekit-client';
import { api } from '@/api/client';
import { errorText } from '@/api/errors';
import { useApi } from '@/api/useApi';
import { aiConsentWithdrawn, consentPath, useAuth } from '@/auth/AuthContext';
import { AiMark } from '@/components/common/Ai';
import { AiNotice } from '@/components/common/AiNotice';
import { designStyles, EvidenceQuote, StatusPill, type PillTone } from '@/components/common/DesignBlocks';
import { formatDate } from '@/components/common/format';
import { CheckIcon, ExternalIcon, MicIcon, MicOffIcon, TrashIcon, VideoIcon } from '@/components/common/icons';
import { Blocked, Empty, ErrorPanel, InlineError, Loading } from '@/components/common/States';
import { useConfirmFocus } from '@/components/common/useConfirmFocus';
import { t } from '@/i18n';
import { paths } from '@/routes/paths';
import w from '@/styles/workspace.module.css';
import type { FeedbackOut, SessionOut, SessionSummaryOut } from '@/types/interview';

type InterviewTab = 'room' | 'history' | 'feedback';

const READY_ATTRIBUTE = 'cs_ready';
const AVATAR_IDENTITY = 'anam-avatar-agent';
const PUBLISH_ON_BEHALF = 'lk.publish_on_behalf';
const POLL_MS = 2000;
const AGENT_JOIN_TIMEOUT_MS = 20000;

const DEPTH_KEYS: { value: 1 | 2 | 3; labelKey: 'm6.sInt.depth1' | 'm6.sInt.depth2' | 'm6.sInt.depth3' }[] = [
  { value: 1, labelKey: 'm6.sInt.depth1' },
  { value: 2, labelKey: 'm6.sInt.depth2' },
  { value: 3, labelKey: 'm6.sInt.depth3' },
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

/**
 * Job Seeker AI Voice & Anam Avatar Interview UI matching ui-design/Job seeker · AI Interviews.png.
 * Follows interview_agent/devclient/app.js LiveKit rules (microphone-only publish, restricted mic subscribers,
 * local-only muted camera PiP, masked transcript polling, and D63 rubric feedback without scores/verdicts).
 */
export default function SeekerInterviews() {
  const { user } = useAuth();
  const [params] = useSearchParams();
  const initialJobId = Number(params.get('jobId')) || null;

  const consent = useApi(() => api.interviewConsent(), []);
  const jobs = useApi(() => api.jobs({ limit: 40, offset: 0 }), []);
  const history = useApi(() => api.interviewSessions({ limit: 30, offset: 0 }), []);

  const [tab, setTab] = useState<InterviewTab>('room');
  const [jobId, setJobId] = useState<number | null>(initialJobId);
  const [depth, setDepth] = useState<1 | 2 | 3>(2);
  const [agreed, setAgreed] = useState(false);

  const [session, setSession] = useState<SessionOut | null>(null);
  const [feedbackId, setFeedbackId] = useState<number | null>(null);
  const [feedback, setFeedback] = useState<FeedbackOut | null>(null);
  const [feedbackBusy, setFeedbackBusy] = useState(false);
  const [feedbackError, setFeedbackError] = useState<unknown>(null);

  const [roomState, setRoomState] = useState<'idle' | 'connecting' | 'live' | 'ended'>('idle');
  const [statusMsg, setStatusMsg] = useState('Ready to start a voice & avatar interview practice session.');
  const [roomError, setRoomError] = useState<string | null>(null);
  const [hasAvatarVideo, setHasAvatarVideo] = useState(false);
  const [hasLocalPreview, setHasLocalPreview] = useState(false);
  const [micMuted, setMicMuted] = useState(false);
  const [busyAction, setBusyAction] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const deleteFocus = useConfirmFocus<HTMLButtonElement, HTMLDivElement>(confirmDeleteId !== null);

  const avatarVideoRef = useRef<HTMLVideoElement | null>(null);
  const previewVideoRef = useRef<HTMLVideoElement | null>(null);
  const audioContainerRef = useRef<HTMLDivElement | null>(null);

  const roomRef = useRef<Room | null>(null);
  const previewStreamRef = useRef<MediaStream | null>(null);
  const pollRef = useRef<number | null>(null);
  const agentTimerRef = useRef<number | null>(null);
  const agentJoinedRef = useRef(false);
  const allowedAgentsRef = useRef<Set<string>>(new Set());
  const sessionIdRef = useRef<number | null>(null);

  const effectiveJobId = jobId ?? (jobs.state.status === 'ok' ? jobs.state.data.items[0]?.id ?? null : null);

  const stopPreview = useCallback(() => {
    if (previewStreamRef.current) {
      previewStreamRef.current.getTracks().forEach((t) => t.stop());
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
    if (!navigator.mediaDevices?.getUserMedia) return;
    let stream: MediaStream | null = null;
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
    stream.getAudioTracks().forEach((t) => t.stop());
    const video = stream.getVideoTracks();
    if (video.length > 0) {
      const localOnly = new MediaStream(video);
      previewStreamRef.current = localOnly;
      if (previewVideoRef.current) previewVideoRef.current.srcObject = localOnly;
      setHasLocalPreview(true);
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
        setStatusMsg(`Session ${detail.status}${detail.end_reason ? ` (${detail.end_reason})` : ''}. Feedback is ready.`);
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
        setStatusMsg('Avatar joined. Preparing video and voice...');
        return;
      }
      if (participant.kind === ParticipantKind.AGENT || !participant.identity.startsWith('candidate-')) {
        agentJoinedRef.current = true;
        if (agentTimerRef.current !== null) {
          window.clearTimeout(agentTimerRef.current);
          agentTimerRef.current = null;
        }
        setRoomError(null);
        setStatusMsg('AI Interviewer joined. Speak naturally when greeted.');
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
    setStatusMsg('Connected. Waiting for the AI interviewer...');
    setRoomState('live');

    agentTimerRef.current = window.setTimeout(() => {
      if (!agentJoinedRef.current) {
        setRoomError('The AI interviewer did not join within 20 seconds. You can end this session or wait if the worker is starting up.');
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
    setRoomState('connecting');
    setStatusMsg('Creating interview session and connecting media...');
    try {
      await openPreview();
      let activeId = rejoinId ?? null;
      if (!activeId && effectiveJobId && consent.state.status === 'ok') {
        const created = await api.createInterviewSession(effectiveJobId, {
          consent_transcript: true,
          consent_version: consent.state.data.version,
          depth,
        });
        setSession(created.session);
        activeId = created.session.id;
      } else if (activeId) {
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
      setStatusMsg('Interview ended. Generate feedback below.');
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
      setTab(detail.status === 'active' ? 'room' : 'feedback');
      if (detail.status !== 'active') void loadFeedback(detail.id);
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

  return (
    <div className={w.page}>
      <div className={w.rowBetween}>
        <div className={designStyles.tabs} role="tablist" aria-label={t('page.seeker.interviews.title')}>
          {(
            [
              ['room', t('m6.sInt.tabRoom')],
              ['history', `${t('m6.sInt.tabHistory')}${history.state.status === 'ok' ? ` (${history.state.data.total})` : ''}`],
              ['feedback', t('m6.sInt.tabFeedback')],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={tab === key}
              className={tab === key ? designStyles.tabActive : designStyles.tab}
              onClick={() => setTab(key)}
            >
              {label}
            </button>
          ))}
        </div>
        {tab === 'room' && (roomState === 'idle' || roomState === 'ended') && jobs.state.status === 'ok' && (
          <select
            className={w.talentJobSelect}
            aria-label={t('m6.sInt.roleLabel')}
            value={effectiveJobId ?? ''}
            onChange={(e) => setJobId(Number(e.target.value))}
          >
            {jobs.state.data.items.map((j) => (
              <option key={j.id} value={j.id}>
                {j.title} — {j.company_name}
              </option>
            ))}
          </select>
        )}
      </div>

      {/* Hidden container for remote WebRTC audio tracks */}
      <div ref={audioContainerRef} style={{ display: 'none' }} aria-hidden="true" />

      {tab === 'room' && (
        <div className={w.stackLg}>
          {/* Active session recovery banner */}
          {activeServerSession && roomState === 'idle' && (
            <div className={w.card} style={{ background: 'var(--ds-accent-wash)', borderColor: 'var(--ds-ai-line)', display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
              <div>
                <strong style={{ fontSize: 14.5 }}>{t('m6.sInt.activeBannerTitle')}</strong>
                <p style={{ margin: '2px 0 0', fontSize: 13, color: 'var(--ds-ink-2)' }}>
                  {activeServerSession.job_title ?? `Job #${activeServerSession.job_id}`} · {formatDate(activeServerSession.started_at)} ({activeServerSession.turn_count})
                </p>
              </div>
              <button type="button" className={w.btnEmerald} disabled={busyAction} onClick={() => void startInterview(activeServerSession.id)}>
                {t('m6.sInt.rejoin')}
              </button>
            </div>
          )}

          {/* Setup controls when idle / ended */}
          {(roomState === 'idle' || roomState === 'ended') && (
            <section className={w.card} style={{ display: 'grid', gap: 16 }}>
              <div className={w.autoGrid}>
                <div className={w.filterField}>
                  <span className={w.filterLabel}>{t('m6.sInt.depthLabel')}</span>
                  <div className={w.chipRow}>
                    {DEPTH_KEYS.map((opt) => (
                      <button
                        key={opt.value}
                        type="button"
                        className={w.filterPill}
                        data-active={depth === opt.value}
                        onClick={() => setDepth(opt.value)}
                      >
                        {t(opt.labelKey)}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {consent.state.status === 'ok' && (
                <div style={{ background: 'var(--ds-sunken)', borderRadius: 14, padding: '14px 16px', border: '1px solid var(--ds-line)', display: 'grid', gap: 8 }}>
                  <strong style={{ fontSize: 13.5 }}>
                    {consent.state.data.title} (v{consent.state.data.version})
                  </strong>
                  <ul style={{ margin: 0, paddingLeft: 18, fontSize: 12.5, color: 'var(--ds-ink-2)', display: 'grid', gap: 4 }}>
                    {consent.state.data.items.map((it) => (
                      <li key={it.key}>{it.text}</li>
                    ))}
                  </ul>
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 13, fontWeight: 600, marginTop: 4, cursor: 'pointer' }}>
                    <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} />
                    {t('m6.sInt.agreeLabel')}
                  </label>
                </div>
              )}

              <div className={w.rowBetween}>
                <span style={{ fontSize: 13, color: 'var(--ds-muted)' }}>{statusMsg}</span>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                  {feedbackId && roomState === 'ended' && (
                    <button type="button" className={w.btnOutline} onClick={() => void loadFeedback(feedbackId)}>
                      {t('m6.sInt.viewFeedback')}
                    </button>
                  )}
                  <button
                    type="button"
                    className={w.btnEmerald}
                    disabled={!effectiveJobId || !agreed || busyAction || consent.state.status !== 'ok'}
                    onClick={() => void startInterview()}
                  >
                    <VideoIcon width={16} height={16} /> {t('m6.sInt.startBtn')}
                  </button>
                </div>
              </div>
              {roomError && <InlineError>{roomError}</InlineError>}
            </section>
          )}

          {/* Live Avatar Stage + Transcript Grid */}
          <div className={w.interviewGrid}>
            {/* Avatar Video Stage */}
            <section className={w.studioCard}>
              <div className={w.studioStage}>
                <video
                  ref={avatarVideoRef}
                  autoPlay
                  playsInline
                  style={{ width: '100%', height: '100%', maxHeight: 420, objectFit: 'cover', display: hasAvatarVideo ? 'block' : 'none' }}
                />
                {!hasAvatarVideo && (
                  <div style={{ textAlign: 'center', padding: 28, display: 'grid', gap: 10, justifyItems: 'center', maxWidth: 400 }}>
                    <div style={{ width: 56, height: 56, borderRadius: '50%', background: 'rgb(25 195 141 / 0.16)', display: 'grid', placeItems: 'center', color: 'var(--ds-emerald)' }}>
                      <MicIcon width={26} height={26} />
                    </div>
                    <strong style={{ fontSize: 16 }}>{t('m6.sInt.studioTitle')}</strong>
                    <p style={{ margin: 0, fontSize: 13, color: 'var(--mkt-muted)', lineHeight: 1.5 }}>{statusMsg}</p>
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
                    width: 140,
                    height: 100,
                    objectFit: 'cover',
                    borderRadius: 12,
                    border: '1.5px solid rgb(255 255 255 / 0.25)',
                    background: 'var(--ds-dark-card-soft)',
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
                  {roomState === 'live'
                    ? micMuted
                      ? t('m6.sInt.micMuted')
                      : t('m6.sInt.micLive')
                    : t('m6.sInt.micOff')}
                </div>
                {(roomState === 'live' || roomState === 'connecting') && (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                    {roomState === 'live' && (
                      <button
                        type="button"
                        className={`${w.btnOutline} ${w.btnSm}`}
                        aria-pressed={micMuted}
                        onClick={() => void toggleMic()}
                      >
                        {micMuted ? <MicOffIcon width={14} height={14} /> : <MicIcon width={14} height={14} />}
                        {micMuted ? t('m6.sInt.unmuteMic') : t('m6.sInt.muteMic')}
                      </button>
                    )}
                    <button
                      type="button"
                      className={`${w.btnDanger} ${w.btnSm}`}
                      disabled={busyAction}
                      onClick={() => void endInterview()}
                    >
                      {t('m6.sInt.endBtn')}
                    </button>
                  </div>
                )}
              </div>
              {roomError && roomState !== 'idle' && roomState !== 'ended' && (
                <div style={{ padding: '0 16px 12px' }}>
                  <InlineError>{roomError}</InlineError>
                </div>
              )}
            </section>

            {/* Topics + Live Masked Transcript */}
            <aside className={w.card} style={{ display: 'grid', gap: 14, alignContent: 'start', maxHeight: 460, overflowY: 'auto' }}>
              <div className={w.rowBetween}>
                <h2 style={{ margin: 0, fontSize: 15.5, fontWeight: 700 }}>{t('m6.sInt.topicsTitle')}</h2>
                {session && <StatusPill tone={session.status === 'active' ? 'emerald' : 'neutral'}>{session.status}</StatusPill>}
              </div>

              {session && session.topics.length > 0 && (
                <div className={w.chipRow}>
                  {session.topics.map((tp) => (
                    <StatusPill key={tp.id} tone={TOPIC_TONE[tp.status] ?? 'neutral'}>
                      {tp.name}
                    </StatusPill>
                  ))}
                </div>
              )}

              {!session || session.turns.length === 0 ? (
                <p style={{ margin: 0, fontSize: 13, color: 'var(--ds-muted)' }}>
                  {t('m6.sInt.transcriptEmpty')}
                </p>
              ) : (
                <ul className={w.transcriptList}>
                  {session.turns.map((turn) => {
                    const isAgent = turn.role === 'agent';
                    return (
                      <li
                        key={turn.turn_index}
                        className={isAgent ? w.transcriptAgent : w.transcriptUser}
                      >
                        <strong style={{ display: 'block', fontSize: 11.5, color: isAgent ? 'var(--ds-muted)' : 'var(--ds-match-from)', marginBottom: 2 }}>
                          {isAgent ? t('m6.sInt.roleAgent') : t('m6.sInt.roleYou')}
                        </strong>
                        {turn.text}
                      </li>
                    );
                  })}
                </ul>
              )}
            </aside>
          </div>
        </div>
      )}

      {tab === 'history' && (
        <section className={w.tableCard}>
          {history.state.status === 'loading' && <Loading rows={5} />}
          {history.state.status === 'error' && <ErrorPanel error={history.state.error} onRetry={history.reload} />}
          {history.state.status === 'ok' && (
            <>
              <AiNotice notice={history.state.data.notice} />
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
              {history.state.data.items.length === 0 ? (
                <Empty
                  title={t('m6.sInt.historyEmptyTitle')}
                  body={t('m6.sInt.historyEmptyBody')}
                  action={<button type="button" className={w.btnInk} onClick={() => setTab('room')}>{t('m6.sInt.openRoom')}</button>}
                />
              ) : (
                <div className={w.tableWrap}>
                  <table className={`${w.dataTable} ${w.responsiveTable}`}>
                    <thead>
                      <tr>
                        <th>{t('m6.sInt.colRole')}</th>
                        <th>{t('m6.sInt.colDate')}</th>
                        <th>{t('m6.sInt.colTurns')}</th>
                        <th>{t('m6.sInt.colStatus')}</th>
                        <th>{t('m6.sInt.colFeedback')}</th>
                        <th />
                      </tr>
                    </thead>
                    <tbody>
                      {history.state.data.items.map((item) => (
                        <tr key={item.id}>
                          <td data-label={t('m6.sInt.colRole')}>
                            <div style={{ fontWeight: 600 }}>{item.job_title ?? `Job #${item.job_id}`}</div>
                            {item.job_location && <div style={{ fontSize: 12, color: 'var(--ds-muted)' }}>{item.job_location}</div>}
                          </td>
                          <td data-label={t('m6.sInt.colDate')}>{formatDate(item.started_at)}</td>
                          <td data-label={t('m6.sInt.colTurns')}>{item.turn_count}</td>
                          <td data-label={t('m6.sInt.colStatus')}>
                            <StatusPill tone={item.status === 'completed' ? 'emerald' : item.status === 'active' ? 'blue' : 'neutral'}>
                              {item.status}
                            </StatusPill>
                          </td>
                          <td data-label={t('m6.sInt.colFeedback')}>{item.has_feedback ? <CheckIcon width={15} height={15} /> : '—'}</td>
                          <td style={{ textAlign: 'right' }}>
                            <div style={{ display: 'inline-flex', gap: 6 }}>
                              <button
                                type="button"
                                className={`${w.btnOutline} ${w.btnSm}`}
                                onClick={() => void inspectHistorySession(item)}
                              >
                                {item.status === 'active' ? t('m6.sInt.openRoom') : t('m6.sInt.tabFeedback')}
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
                </div>
              )}
            </>
          )}
        </section>
      )}

      {tab === 'feedback' && (
        <div className={w.stackLg}>
          {feedbackBusy && <Loading rows={6} />}
          {feedbackError != null && <ErrorPanel error={feedbackError} onRetry={() => feedbackId && void loadFeedback(feedbackId)} />}
          {!feedbackBusy && !feedback && feedbackId && (
            <Empty
              title={t('m6.sInt.feedbackReadyTitle')}
              body={t('m6.sInt.feedbackReadyBody')}
              action={<button type="button" className={w.btnEmerald} onClick={() => void loadFeedback(feedbackId)}>{t('m6.sInt.feedbackLoadBtn')}</button>}
            />
          )}
          {!feedbackBusy && !feedback && !feedbackId && (
            <Empty
              title={t('m6.sInt.feedbackEmptyTitle')}
              body={t('m6.sInt.feedbackEmptyBody')}
              action={<button type="button" className={w.btnInk} onClick={() => setTab('history')}>{t('m6.sInt.viewHistory')}</button>}
            />
          )}
          {feedback && <FeedbackReportView data={feedback} />}
        </div>
      )}
    </div>
  );
}

function FeedbackReportView({ data }: { data: FeedbackOut }) {
  const { report } = data;
  return (
    <div className={w.stackLg}>
      <AiNotice notice={data.notice} method={report.method} />
      {report.rubric_notice && (
        <p style={{ margin: 0, fontSize: 12.5, color: 'var(--ds-muted)' }}>
          <AiMark size="sm" /> {report.rubric_notice}
        </p>
      )}

      {/* Topic coverage (practice feedback carries no scores or verdicts) */}
      <section className={w.card} style={{ display: 'grid', gap: 12 }}>
        <h2 style={{ margin: 0, fontSize: 16.5, fontWeight: 700 }}>{t('m6.sInt.topicCoverage')}</h2>
        <div className={w.chipRow}>
          {report.topics.map((tp) => (
            <StatusPill key={tp.topic_id} tone={TOPIC_TONE[tp.status] ?? 'neutral'}>
              {tp.name} · {tp.status.replace('_', ' ')}
            </StatusPill>
          ))}
        </div>
      </section>

      <div className={w.autoGridLg}>
        <section className={w.card} style={{ display: 'grid', gap: 12, alignContent: 'start' }}>
          <h2 style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>{t('m6.sInt.strengths')}</h2>
          {report.strengths.length === 0 ? (
            <p style={{ margin: 0, fontSize: 13, color: 'var(--ds-muted)' }}>{t('m6.sInt.noStrengths')}</p>
          ) : (
            <div style={{ display: 'grid', gap: 12 }}>
              {report.strengths.map((s, idx) => (
                <div key={`${s.topic_id}-${idx}`} style={{ display: 'grid', gap: 6 }}>
                  <p style={{ margin: 0, fontSize: 13.5, fontWeight: 600 }}>{s.text}</p>
                  {s.quotes.map((q, qi) => (
                    <EvidenceQuote key={qi} quote={q} />
                  ))}
                </div>
              ))}
            </div>
          )}
        </section>

        <section className={w.card} style={{ display: 'grid', gap: 12, alignContent: 'start' }}>
          <h2 style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>{t('m6.sInt.gaps')}</h2>
          {report.gaps.length === 0 && report.improvements.length === 0 ? (
            <p style={{ margin: 0, fontSize: 13, color: 'var(--ds-muted)' }}>{t('m6.sInt.noGaps')}</p>
          ) : (
            <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13.5, display: 'grid', gap: 8 }}>
              {report.gaps.map((g, idx) => (
                <li key={`${g.topic_id}-${idx}`}>{g.text}</li>
              ))}
              {report.improvements.map((imp, idx) => (
                <li key={`imp-${idx}`} style={{ color: 'var(--ds-ink-2)' }}>{imp}</li>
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
              <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13.5, display: 'grid', gap: 8 }}>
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
                      href={res.url}
                      target="_blank"
                      rel="noreferrer noopener"
                      style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13.5, fontWeight: 600, color: 'var(--ds-blue-text)', textDecoration: 'none' }}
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

      <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
        <Link to={paths.seeker.jobs} className={w.btnOutline}>
          {t('m6.sInt.backToJobs')}
        </Link>
      </div>
    </div>
  );
}
