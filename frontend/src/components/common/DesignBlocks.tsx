import type { ReactNode } from 'react';
import s from './DesignBlocks.module.css';

export function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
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
}: {
  name: string;
  size?: number;
  tone?: (typeof AVATAR_TONES)[number];
}) {
  return (
    <span
      className={s.initials}
      data-tone={tone ?? toneForName(name)}
      style={{ width: size, height: size, fontSize: Math.max(11, Math.round(size * 0.36)) }}
      aria-hidden="true"
    >
      {initialsOf(name)}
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

/** Circular score gauge matching the dark forest score cards and light inline rings in ui-design/. */
export function ScoreRing({
  score,
  size = 44,
  stroke = 3.5,
  surface = 'light',
  unit = '%',
  colorMode = 'auto',
}: {
  score: number;
  size?: number;
  stroke?: number;
  surface?: 'light' | 'dark';
  unit?: string;
  colorMode?: 'auto' | 'emerald' | 'blue';
}) {
  const clamped = Math.max(0, Math.min(100, Math.round(score)));
  const r = (size - stroke) / 2;
  const circ = 2 * Math.PI * r;
  const offset = circ * (1 - clamped / 100);

  let strokeColor = '#19c38d';
  if (surface === 'dark') {
    strokeColor = '#20d39a';
  } else if (colorMode === 'blue') {
    strokeColor = '#2563eb';
  } else if (colorMode === 'auto') {
    if (clamped >= 88) strokeColor = '#2563eb';
    else if (clamped >= 60) strokeColor = '#19c38d';
    else if (clamped >= 45) strokeColor = '#d97706';
    else strokeColor = '#dc2626';
  }

  const trackColor = surface === 'dark' ? 'rgb(255 255 255 / 0.16)' : '#e6ebf0';
  const textColor = surface === 'dark' ? '#ffffff' : '#111315';
  const fontSize = size >= 90 ? Math.round(size * 0.3) : Math.max(11, Math.round(size * 0.31));

  return (
    <span className={s.ringWrap} style={{ width: size, height: size }} aria-label={`${clamped}${unit}`}>
      <svg className={s.ringSvg} width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={trackColor} strokeWidth={stroke} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={strokeColor}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={circ}
          strokeDashoffset={offset}
        />
      </svg>
      <span className={s.ringValue} style={{ color: textColor, fontSize }}>
        {clamped}
        {unit && <span className={s.ringUnit}>{unit}</span>}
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

/** Right-side AI Insights panel matching the two-column layout in AI Jobs, Job Detail, and AI Candidates. */
export function AiInsightsPanel({
  title = 'AI Insights',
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
          <span className={s.insightsOrb} aria-hidden="true">
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none">
              <path
                d="M16.2 9.2A5.5 5.5 0 1 0 16.2 14.8"
                stroke="#093126"
                strokeWidth="2.4"
                strokeLinecap="round"
              />
              <circle cx="16.2" cy="12" r="1.7" fill="#093126" />
            </svg>
          </span>
          <div>
            <h2 className={s.insightsTitle}>{title}</h2>
            <p className={s.insightsSub}>{subtitle}</p>
          </div>
        </div>
        {headerAction}
      </div>
      {children}
    </aside>
  );
}

export { s as designStyles };
