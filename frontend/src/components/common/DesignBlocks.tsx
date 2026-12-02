import type { CSSProperties, ReactNode } from 'react';
import { AiMark } from '@/components/common/Ai';
import { SlidingPill } from '@/components/common/appMotion';
import { t } from '@/i18n';
import s from './DesignBlocks.module.css';

export function initialsOf(name: string): string {
  const parts = name
    .trim()
    .split(/\s+/)
    .map((part) => part.replace(/^[^\p{L}\p{N}]+/u, ''))
    .filter(Boolean);
  if (parts.length === 0) return 'CS';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

const AVATAR_TONES = ['mint', 'slate', 'sand', 'lavender', 'rose'] as const;
export function toneForName(name: string) {
  let hash = 0;
  for (let i = 0; i < name.length; i += 1) hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
  return AVATAR_TONES[hash % AVATAR_TONES.length];
}

export function InitialsAvatar({
  name,
  size = 36,
  tone,
  src,
}: {
  name: string;
  size?: number;
  tone?: (typeof AVATAR_TONES)[number];
  src?: string | null;
}) {
  return (
    <span
      className={s.initials}
      data-tone={tone ?? toneForName(name)}
      style={{
        width: size,
        height: size,
        fontSize: Math.max(11, Math.round(size * 0.36)),
        overflow: 'hidden',
      }}
      aria-hidden="true"
    >
      {src ? (
        <img
          src={src}
          alt=""
          style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
        />
      ) : (
        initialsOf(name)
      )}
    </span>
  );
}

export function CompanyMonogram({ name, size = 38, dark = false }: { name: string; size?: number; dark?: boolean }) {
  return (
    <span
      className={s.monogram}
      data-dark={dark ? 'true' : undefined}
      style={{ width: size, height: size, fontSize: Math.max(12, Math.round(size * 0.34)) }}
      aria-hidden="true"
    >
      {initialsOf(name)}
    </span>
  );
}

/** Shared threshold for "Strong fit" counts across recruiter overview and applicant views. */
export const STRONG_FIT_THRESHOLD = 75;

/** Circular score gauge matching the dark forest score cards and light inline rings. */
export function ScoreRing({
  score,
  size = 44,
  stroke = 3.5,
  surface = 'light',
  unit,
  colorMode = 'auto',
}: {
  score: number;
  size?: number;
  stroke?: number;
  surface?: 'light' | 'dark';
  unit?: string;
  colorMode?: 'auto' | 'emerald' | 'blue';
}) {
  const clamped = Math.max(0, Math.min(100, Math.floor(score)));
  const localizedPoints = t('match.points').trim();
  const resolvedUnit =
    unit === '' ? '' : unit === undefined || unit === 'pts' ? (size >= 56 ? localizedPoints : '') : unit;
  const r = (size - stroke) / 2;
  const circ = 2 * Math.PI * r;
  const offset = circ * (1 - clamped / 100);

  let strokeColor = 'var(--ds-emerald)';
  if (surface === 'dark') {
    strokeColor = 'var(--ds-emerald-ring)';
  } else if (colorMode === 'blue') {
    strokeColor = 'var(--ds-blue)';
  } else if (colorMode === 'auto') {
    if (clamped >= 88) strokeColor = 'var(--ds-blue)';
    else if (clamped >= 60) strokeColor = 'var(--ds-emerald)';
    else if (clamped >= 45) strokeColor = 'var(--color-gap)';
    else strokeColor = 'var(--color-danger-line)';
  }

  const trackColor = surface === 'dark' ? 'rgb(255 255 255 / 0.16)' : 'var(--ds-line)';
  const textColor = surface === 'dark' ? 'var(--ds-on-match)' : 'var(--ds-ink)';
  const longUnit = resolvedUnit.length >= 4;
  const fontSize = size >= 90 ? Math.round(size * (longUnit ? 0.25 : 0.28)) : Math.max(11, Math.round(size * (longUnit ? 0.26 : 0.3)));

  return (
    <span
      className={s.ringWrap}
      style={{ width: size, height: size }}
      aria-label={`${clamped}${resolvedUnit ? ` ${resolvedUnit}` : t('match.points')}`}
    >
      <svg className={s.ringSvg} width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={trackColor} strokeWidth={stroke} />
        <circle
          className={s.ringArc}
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={strokeColor}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={circ}
          strokeDashoffset={offset}
          style={{ '--ring-circ': circ, '--ring-offset': offset } as CSSProperties}
        />
      </svg>
      <span className={s.ringValue} style={{ color: textColor, fontSize }} aria-hidden="true">
        {clamped}
        {resolvedUnit && <span className={s.ringUnit}>{resolvedUnit}</span>}
      </span>
    </span>
  );
}

/** Verbatim CV evidence line with mint highlight and optional superscript criterion tag. */
export function EvidenceQuote({
  quote,
  code,
  source,
}: {
  quote: string;
  code?: string;
  source?: string;
}) {
  return (
    <div className={s.evidence}>
      <p className={s.evidenceLine}>
        <span className={s.evidenceHighlight}>{quote}</span>
        {code && <sup className={s.evidenceCode}>{code}</sup>}
      </p>
      {source && <p className={s.evidenceSource}>{source}</p>}
    </div>
  );
}

export type PillTone = 'emerald' | 'blue' | 'amber' | 'red' | 'neutral';

export function StatusPill({ tone = 'neutral', children }: { tone?: PillTone; children: ReactNode }) {
  return (
    <span className={s.statusPill} data-tone={tone}>
      <span className={s.statusDot} aria-hidden="true" />
      {children}
    </span>
  );
}

/** Right-side contextual AI summary panel used in AI Jobs, Job Detail, and AI Candidates. */
export function AiInsightsPanel({
  title = 'AI Summary',
  subtitle,
  headerAction,
  children,
}: {
  title?: string;
  subtitle: string;
  headerAction?: ReactNode;
  children: ReactNode;
}) {
  return (
    <aside className={s.insightsPanel} aria-label={title}>
      <div className={s.insightsHeader}>
        <div className={s.insightsBrand}>
          <div className={s.insightsTitleRow}>
            <AiMark size="sm" />
            <h2 className={s.insightsTitle}>{title}</h2>
          </div>
          <p className={s.insightsSub}>{subtitle}</p>
        </div>
        {headerAction}
      </div>
      <div className={s.insightsBody}>{children}</div>
    </aside>
  );
}

/** Shared-element white pill that glides physically between active segmented/tab buttons. */
export function SegmentedTabPill({ layoutId }: { layoutId: string }) {
  return <SlidingPill layoutId={layoutId} className={s.segPillBg} />;
}

export { s as designStyles };
