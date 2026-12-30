import { useEffect, useRef, useState } from 'react';
import type { ApiState } from '@/api/useApi';
import { StatusPill } from '@/components/common/DesignBlocks';
import { formatDate } from '@/components/common/format';
import {
  CheckIcon,
  ChevronDownIcon,
  ChevronUpIcon,
  MicIcon,
  MicOffIcon,
  ShieldLockIcon,
  SparkleIcon,
  VideoIcon,
} from '@/components/common/icons';
import { cx } from '@/components/common/Page';
import { LOCALE_META, SUPPORTED_LOCALES, type Locale } from '@/components/common/locale';
import { InlineError, Loading } from '@/components/common/States';
import { t, type MessageKey } from '@/i18n';
import w from '@/styles/workspace.module.css';
import type { ConsentTextOut, SessionSummaryOut } from '@/types/interview';
import type { JobListItem } from '@/types/job';
import css from './Interviews.module.css';
import { DEPTH_OPTIONS, formatElapsed, isActiveSessionStatus, sessionStatusLabel, TOPIC_TONE, topicLabel } from './labels';
import type { InterviewRoom } from './useInterviewRoom';

// The transcript consent in the interface language: one key per item of GET /api/interview-consent (same version in every language)
const CONSENT_ITEMS: Record<string, MessageKey> = {
  processing: 'interview.consent.processing',
  processors: 'interview.consent.processors',
  purpose: 'interview.consent.purpose',
  retention: 'interview.consent.retention',
  access: 'interview.consent.access',
  deletion: 'interview.consent.deletion',
  separate: 'interview.consent.separate',
};

export type Depth = 1 | 2 | 3;

/** A session still open on the server while no room is connected: rejoin it or end it. */
export function OpenSessionBanner({
  session,
  busy,
  onRejoin,
  onEnd,
}: {
  session: SessionSummaryOut;
  busy: boolean;
  onRejoin: () => void;
  onEnd: () => void;
}) {
  return (
    <div className={cx(w.card, css.banner, css.bannerOpen)}>
      <div>
        <strong className={css.bannerTitle}>{t('m6.sInt.activeBannerTitle')}</strong>
        <p className={css.bannerText}>
          {session.job_title ?? t('m6.sInt.jobFallback', { id: session.job_id })} · {formatDate(session.created_at)}
        </p>
      </div>
      <div className={css.actions}>
        {session.joinable && (
          <button type="button" className={w.btnEmerald} disabled={busy} onClick={onRejoin}>
            {t('m6.sInt.rejoin')}
          </button>
        )}
        <button type="button" className={w.btnOutline} disabled={busy} onClick={onEnd}>
          {t('m6.sInt.endBtn')}
        </button>
      </div>
    </div>
  );
}

export function EndedBanner({ statusMsg, onViewFeedback }: { statusMsg: string; onViewFeedback: () => void }) {
  return (
    <div className={cx(w.card, css.banner, css.bannerEnded)}>
      <div className={css.bannerLead}>
        <span className={css.checkBadge}>
          <CheckIcon width={16} height={16} />
        </span>
        <div>
          <strong className={css.bannerTitleDone}>{t('m6.sInt.sessionEndedBanner')}</strong>
          <p className={css.bannerNote}>{statusMsg}</p>
        </div>
      </div>
      <button type="button" className={w.btnInk} onClick={onViewFeedback}>
        <SparkleIcon width={14} height={14} />
        {t('m6.sInt.viewFeedback')}
      </button>
    </div>
  );
}

/** Before a session (or after one ended): the camera/mic preview stage and the role, depth, language and consent choices. */
export function Lobby({
  room,
  jobs,
  jobItems,
  jobId,
  selectedJob,
  onJob,
  depth,
  onDepth,
  language,
  onLanguage,
  consent,
  agreed,
  onAgreed,
  onStart,
}: {
  room: InterviewRoom;
  jobs: ApiState<unknown>;
  jobItems: JobListItem[];
  jobId: number | null;
  selectedJob: JobListItem | null;
  onJob: (id: number) => void;
  depth: Depth;
  onDepth: (depth: Depth) => void;
  language: Locale;
  onLanguage: (language: Locale) => void;
  consent: ApiState<ConsentTextOut>;
  agreed: boolean;
  onAgreed: (agreed: boolean) => void;
  onStart: () => void;
}) {
  const [termsOpen, setTermsOpen] = useState(false);
  const { hasLocalPreview, statusMsg, roomError, busyAction } = room;

  return (
    <div className={w.interviewLobby}>
      {/* Left: Dark Studio Camera / Mic Preview Stage */}
      <section className={cx(w.lobbyStage, css.onDark)}>
        <div className={w.studioTopBar}>
          <span className={w.livePill}>
            <SparkleIcon width={12} height={12} className={css.emeraldIcon} />
            {t('m6.sInt.studioTitle')}
          </span>
          <button type="button" className={w.studioGhostBtn} onClick={() => void room.togglePreview()}>
            <VideoIcon width={13} height={13} />
            {hasLocalPreview ? t('m6.sInt.stopCamera') : t('m6.sInt.testCamera')}
          </button>
        </div>

        {hasLocalPreview ? (
          <video ref={room.previewVideoRef} muted autoPlay playsInline className={css.previewFull} />
        ) : (
          <div className={css.stageIdle}>
            <div className={css.micCircle}>
              <MicIcon width={28} height={28} />
            </div>
            <div className={css.stack4}>
              <strong className={css.stageTitle}>{selectedJob ? selectedJob.title : t('m6.sInt.studioTitle')}</strong>
              {selectedJob && (
                <span className={css.stageSub}>
                  {selectedJob.company_name} · {selectedJob.location}
                </span>
              )}
            </div>
            <p className={css.stageStatus}>{statusMsg}</p>
          </div>
        )}

        <div className={cx(w.studioTopBar, css.stageFooter)}>
          <span className={css.inlineIcon}>
            <ShieldLockIcon width={13} height={13} className={css.emeraldIcon} />
            {t('m6.sInt.cameraLocalNote')}
          </span>
        </div>
      </section>

      {/* Right: Configuration Card */}
      <section className={cx(w.card, css.configCard)}>
        <div className={css.stack16}>
          <div>
            <h2 className={css.lobbyHeading}>{t('m6.sInt.lobbyHeading')}</h2>
            <p className={css.lobbyDesc}>{t('m6.sInt.lobbyDesc')}</p>
          </div>

          {/* Role Selector */}
          <div className={w.filterField}>
            <label htmlFor="interview-role-select" className={w.filterLabel}>
              {t('m6.sInt.roleLabel')}
            </label>
            {jobs.status === 'loading' ? (
              <Loading rows={1} panel={false} />
            ) : (
              <select
                id="interview-role-select"
                className={cx(w.jobSelect, css.roleSelect)}
                value={jobId ?? ''}
                onChange={(e) => onJob(Number(e.target.value))}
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
                  onClick={() => onDepth(opt.value)}
                >
                  <span className={w.depthCardTitle}>{t(opt.titleKey)}</span>
                  <span className={w.depthCardSub}>{t(opt.subKey)}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Interview language (D119): defaults to the UI language */}
          <div className={w.filterField}>
            <label htmlFor="interview-language-select" className={w.filterLabel}>
              {t('m6.sInt.languageLabel')}
            </label>
            <select
              id="interview-language-select"
              className={cx(w.jobSelect, css.roleSelect)}
              value={language}
              onChange={(e) => onLanguage(e.target.value as Locale)}
            >
              {SUPPORTED_LOCALES.map((x) => (
                <option key={x} value={x} lang={x}>
                  {LOCALE_META[x].nativeLabel}
                </option>
              ))}
            </select>
          </div>

          {/* Compact Collapsible Consent */}
          {consent.status === 'ok' && (
            <div className={css.consentBox}>
              <label className={css.consentLabel}>
                <input type="checkbox" checked={agreed} onChange={(e) => onAgreed(e.target.checked)} className={css.consentCheck} />
                <span>{t('m6.sInt.agreeLabel')}</span>
              </label>

              <div className={css.termsRow}>
                <button type="button" onClick={() => setTermsOpen((v) => !v)} className={css.termsToggle}>
                  {termsOpen ? <ChevronUpIcon width={13} height={13} /> : <ChevronDownIcon width={13} height={13} />}
                  {termsOpen ? t('m6.sInt.hideTerms') : t('m6.sInt.viewTerms')}
                </button>
                {!termsOpen && <span>(v{consent.data.version})</span>}
              </div>

              {termsOpen && (
                <ul className={css.termsList}>
                  {consent.data.items.map((it) => (
                    <li key={it.key}>
                      {CONSENT_ITEMS[it.key] ? t(CONSENT_ITEMS[it.key], { days: consent.data.retention_days }) : it.text}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>

        <div className={css.stack10}>
          {roomError && <InlineError>{roomError}</InlineError>}
          <button
            type="button"
            className={cx(w.btnEmerald, css.startBtn)}
            disabled={!jobId || !agreed || busyAction || consent.status !== 'ok'}
            onClick={onStart}
          >
            <VideoIcon width={16} height={16} />
            {t('m6.sInt.startBtn')}
          </button>
        </div>
      </section>
    </div>
  );
}

/** While connecting or live: the avatar stage with the camera PiP and controls, and the topics and masked transcript. */
export function LiveStudio({ room, title }: { room: InterviewRoom; title: string }) {
  const { session, roomState, statusMsg, roomError, hasAvatarVideo, hasLocalPreview, micMuted, elapsedSec, busyAction } = room;
  const transcriptEndRef = useRef<HTMLDivElement | null>(null);

  // Auto-scroll live transcript to latest turn
  const turnCount = session?.turns.length ?? 0;
  useEffect(() => {
    if (turnCount > 0) {
      transcriptEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
  }, [turnCount]);

  const coveredTopics = session ? session.topics.filter((tp) => tp.status !== 'not_asked').length : 0;
  const totalTopics = session?.topics.length ?? 0;
  const topicPct = totalTopics > 0 ? Math.round((coveredTopics / totalTopics) * 100) : 0;
  const micState = roomState === 'live' ? (micMuted ? 'muted' : 'live') : 'off';

  return (
    <div className={w.interviewGrid}>
      {/* Avatar Video Stage */}
      <section className={cx(w.studioCard, css.studioCard, css.onDark)}>
        <div className={cx(w.studioStage, css.studioStage)}>
          <div className={w.studioOverlayTop}>
            <span className={w.livePill}>
              <span className={w.liveDot} />
              {roomState === 'live' ? `${t('m6.sInt.liveBadge')} · ${formatElapsed(elapsedSec)}` : t('m6.sInt.connectingBadge')}
            </span>
            <span className={cx(w.livePill, css.rolePill)}>{title}</span>
          </div>

          <video ref={room.avatarVideoRef} autoPlay playsInline className={cx(css.avatarVideo, !hasAvatarVideo && css.hidden)} />
          {!hasAvatarVideo && (
            <div className={css.studioIdle}>
              <div className={css.micCircleLive}>
                <MicIcon width={28} height={28} />
              </div>
              <strong className={css.studioIdleTitle}>{t('m6.sInt.studioTitle')}</strong>
              <p className={css.studioStatus}>{statusMsg}</p>
            </div>
          )}

          {/* Local-only muted camera PiP */}
          <video ref={room.previewVideoRef} muted autoPlay playsInline className={cx(css.pip, !hasLocalPreview && css.hidden)} />
        </div>

        <div className={w.studioControls}>
          <div className={css.micStatus}>
            <span className={css.micDot} data-state={micState} />
            {micState === 'live' ? t('m6.sInt.micLive') : micState === 'muted' ? t('m6.sInt.micMuted') : t('m6.sInt.micOff')}
          </div>
          <div className={css.controls}>
            <button type="button" className={w.studioGhostBtn} onClick={() => void room.togglePreview()}>
              <VideoIcon width={13} height={13} />
              {hasLocalPreview ? t('m6.sInt.stopCamera') : t('m6.sInt.testCamera')}
            </button>
            {roomState === 'live' && (
              <button type="button" className={w.studioGhostBtn} aria-pressed={micMuted} onClick={() => void room.toggleMic()}>
                {micMuted ? <MicOffIcon width={13} height={13} /> : <MicIcon width={13} height={13} />}
                {micMuted ? t('m6.sInt.unmuteMic') : t('m6.sInt.muteMic')}
              </button>
            )}
            <button type="button" className={cx(w.btnDanger, w.btnSm)} disabled={busyAction} onClick={() => void room.end()}>
              {t('m6.sInt.endBtn')}
            </button>
          </div>
        </div>
        {roomError && (
          <div className={css.studioError}>
            <InlineError>{roomError}</InlineError>
          </div>
        )}
      </section>

      {/* Topics Progress + Auto-scrolling Masked Transcript */}
      <aside className={w.transcriptPane}>
        <div className={w.transcriptHead}>
          <div className={w.rowBetween}>
            <h2 className={css.topicsTitle}>{t('m6.sInt.topicsTitle')}</h2>
            {session && (
              <StatusPill tone={isActiveSessionStatus(session.status) ? 'emerald' : 'neutral'}>
                {sessionStatusLabel(session.status)}
              </StatusPill>
            )}
          </div>

          {session && totalTopics > 0 && (
            <div className={css.stack6}>
              <div className={cx(w.rowBetween, css.progressMeta)}>
                <span>{t('m6.sInt.topicProgress', { done: coveredTopics, total: totalTopics })}</span>
                <span className={css.progressPct}>{topicPct}%</span>
              </div>
              <div className={w.topicProgressTrack}>
                <div className={w.topicProgressFill} style={{ transform: `scaleX(${topicPct / 100})` }} />
              </div>
              <div className={cx(w.chipRow, css.topicChips)}>
                {session.topics.map((tp) => (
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
            <p className={css.mutedText}>{t('m6.sInt.transcriptEmpty')}</p>
          ) : (
            <ul className={w.transcriptList}>
              {session.turns.map((turn) => {
                const isAgent = turn.role === 'agent';
                return (
                  <li key={turn.seq} className={isAgent ? w.transcriptAgent : w.transcriptUser}>
                    <strong className={cx(css.speaker, !isAgent && css.speakerYou)}>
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
  );
}
