import { useCallback, useEffect, useRef, useState } from 'react';
import { ParticipantKind, Room, RoomEvent, type RemoteParticipant, type RemoteTrack } from 'livekit-client';
import { api } from '@/api/client';
import { errorText } from '@/api/errors';
import type { Locale } from '@/components/common/locale';
import { t } from '@/i18n';
import type { SessionOut } from '@/types/interview';

const READY_ATTRIBUTE = 'cs_ready';
const AVATAR_IDENTITY = 'simli-avatar-agent';
const PUBLISH_ON_BEHALF = 'lk.publish_on_behalf';
const POLL_MS = 2000;
const AGENT_JOIN_TIMEOUT_MS = 20000;

function isAvatarWorker(participant: RemoteParticipant): boolean {
  return participant.identity === AVATAR_IDENTITY || Boolean(participant.attributes?.[PUBLISH_ON_BEHALF]);
}

export type RoomState = 'idle' | 'connecting' | 'live' | 'ended';
/** A new session for a job, or rejoining one that is still open. */
export type StartWith = { rejoinId: number } | { jobId: number; consentVersion: string; depth: 1 | 2 | 3; language: Locale };
export type InterviewRoom = ReturnType<typeof useInterviewRoom>;

/**
 * The practice-interview room, following interview_agent/devclient/app.js: microphone-only publish, mic audio only for the
 * interview agent, a local-only muted camera preview, and the masked session (topics, transcript) polled while live.
 * `reloadHistory` runs whenever a session starts or ends; `onFinished` gets the id of a session that ended (its feedback).
 */
export function useInterviewRoom({ reloadHistory, onFinished }: { reloadHistory: () => void; onFinished: (sessionId: number) => void }) {
  const [session, setSession] = useState<SessionOut | null>(null);
  const [roomState, setRoomState] = useState<RoomState>('idle');
  const [statusMsg, setStatusMsg] = useState(() => t('m6.sInt.statusReady'));
  const [roomError, setRoomError] = useState<string | null>(null);
  const [hasAvatarVideo, setHasAvatarVideo] = useState(false);
  const [hasLocalPreview, setHasLocalPreview] = useState(false);
  const [micMuted, setMicMuted] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [busyAction, setBusyAction] = useState(false);

  const avatarVideoRef = useRef<HTMLVideoElement | null>(null);
  const audioContainerRef = useRef<HTMLDivElement | null>(null);
  const previewElRef = useRef<HTMLVideoElement | null>(null);

  const roomRef = useRef<Room | null>(null);
  const previewStreamRef = useRef<MediaStream | null>(null);
  const pollRef = useRef<number | null>(null);
  const agentTimerRef = useRef<number | null>(null);
  const agentJoinedRef = useRef(false);
  const allowedAgentsRef = useRef<Set<string>>(new Set());
  const sessionIdRef = useRef<number | null>(null);
  // The poll keeps the callbacks of the render that connected; these refs give it the current ones
  const callbacks = useRef({ reloadHistory, onFinished });
  callbacks.current = { reloadHistory, onFinished };

  // The preview <video> moves between the lobby and the live studio; whichever is mounted shows the camera stream
  const previewVideoRef = useCallback((el: HTMLVideoElement | null) => {
    previewElRef.current = el;
    if (el && previewStreamRef.current) el.srcObject = previewStreamRef.current;
  }, []);

  const stopPreview = useCallback(() => {
    if (previewStreamRef.current) {
      previewStreamRef.current.getTracks().forEach((tr) => tr.stop());
      previewStreamRef.current = null;
    }
    if (previewElRef.current) {
      previewElRef.current.srcObject = null;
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

  // Live elapsed clock while interview is active
  useEffect(() => {
    if (roomState !== 'live') return;
    const timer = window.setInterval(() => setElapsedSec((prev) => prev + 1), 1000);
    return () => window.clearInterval(timer);
  }, [roomState]);

  const openPreview = async () => {
    if (previewStreamRef.current) {
      if (previewElRef.current) previewElRef.current.srcObject = previewStreamRef.current;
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
      if (previewElRef.current) previewElRef.current.srcObject = localOnly;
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
        callbacks.current.onFinished(detail.id);
        setStatusMsg(t('m6.sInt.statusSessionFinished', { status: detail.status }));
        callbacks.current.reloadHistory();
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
        track.detach().forEach((el) => el.remove()); // detach() leaves its <audio> elements in the page
      }
    };

    room.on(RoomEvent.ParticipantConnected, handleParticipantConnected);
    room.on(RoomEvent.TrackSubscribed, handleTrackSubscribed);
    room.on(RoomEvent.TrackUnsubscribed, handleTrackUnsubscribed);
    room.on(RoomEvent.Disconnected, () => {
      stopPreview();
      allowedAgentsRef.current.clear();
      setHasAvatarVideo(false);
      audioContainerRef.current?.replaceChildren(); // the agent's <audio> elements go with the room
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

  const start = async (what: StartWith) => {
    setBusyAction(true);
    setRoomError(null);
    setElapsedSec(0);
    setRoomState('connecting');
    setStatusMsg(t('m6.sInt.statusCreating'));
    let createdOrRejoined = false;
    try {
      await openPreview();
      let activeId: number;
      if ('rejoinId' in what) {
        createdOrRejoined = true;
        setSession(await api.interviewSession(what.rejoinId));
        activeId = what.rejoinId;
      } else {
        const created = await api.createInterviewSession(what.jobId, {
          consent_transcript: true,
          consent_version: what.consentVersion,
          depth: what.depth,
          language: what.language,
        });
        createdOrRejoined = true;
        setSession(created.session);
        activeId = created.session.id;
      }
      sessionIdRef.current = activeId;
      await connectRoom(activeId);
      reloadHistory();
    } catch (e) {
      cleanupRoom();
      setRoomState('idle');
      setStatusMsg(t('m6.sInt.statusReady'));
      setRoomError(errorText(e));
      if (createdOrRejoined) reloadHistory();
    } finally {
      setBusyAction(false);
    }
  };

  /** Ends an open session from the recovery banner (no room is connected). */
  const endOpenSession = async (sessionId: number) => {
    setBusyAction(true);
    setRoomError(null);
    try {
      const updated = await api.endInterviewSession(sessionId);
      setSession(updated);
      onFinished(updated.id);
      reloadHistory();
    } catch (e) {
      setRoomError(errorText(e));
    } finally {
      setBusyAction(false);
    }
  };

  const end = async () => {
    const id = sessionIdRef.current ?? session?.id;
    if (!id) return;
    setBusyAction(true);
    try {
      const updated = await api.endInterviewSession(id);
      setSession(updated);
      onFinished(updated.id);
    } catch (e) {
      setRoomError(errorText(e));
    } finally {
      cleanupRoom();
      setRoomState('ended');
      setStatusMsg(t('m6.sInt.statusEnded'));
      reloadHistory();
      setBusyAction(false);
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

  /** Back to the lobby after a session ended. */
  const reset = () => {
    setRoomState('idle');
    setStatusMsg(t('m6.sInt.statusReady'));
  };

  return {
    session,
    setSession,
    roomState,
    statusMsg,
    roomError,
    setRoomError,
    hasAvatarVideo,
    hasLocalPreview,
    micMuted,
    elapsedSec,
    busyAction,
    isInRoom: roomState === 'connecting' || roomState === 'live',
    avatarVideoRef,
    previewVideoRef,
    audioContainerRef,
    togglePreview,
    start,
    endOpenSession,
    end,
    toggleMic,
    reset,
  };
}
