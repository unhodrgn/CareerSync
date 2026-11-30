import { useId, type CSSProperties } from 'react';
import { t } from '@/i18n';

export type BrandLogoVariant = 'full' | 'brandmark' | 'wordmark';
export type BrandLogoTone = 'light' | 'dark' | 'white' | 'monochrome';

export interface BrandLogoProps {
  /** Which lockup to render: full (mark + wordmark), brandmark only, or wordmark only. */
  variant?: BrandLogoVariant;
  /** Surface tone: light (gradient mark + #242e38/#1a9970), dark (white mark + #fff/#52d2a1), white, or monochrome (currentColor). */
  tone?: BrandLogoTone;
  /** Rendered height in px (or CSS length). Width scales automatically to preserve aspect ratio. */
  height?: number | string;
  className?: string;
  style?: CSSProperties;
  /** Accessible label when not decorative; defaults to CareerSync. */
  alt?: string;
  /** Set true when an adjacent label or link already provides the accessible name. */
  decorative?: boolean;
}

const TONE_COLORS: Record<BrandLogoTone, { career: string; sync: string; markStroke?: string }> = {
  light: { career: '#242e38', sync: '#1a9970' },
  dark: { career: '#ffffff', sync: '#52d2a1', markStroke: '#ffffff' },
  white: { career: '#ffffff', sync: '#ffffff', markStroke: '#ffffff' },
  monochrome: { career: 'currentColor', sync: 'currentColor', markStroke: 'currentColor' },
};

function BrandMarkSvg({ tone, height }: { tone: BrandLogoTone; height: number | string }) {
  const uid = useId().replace(/:/g, '');
  const gradId = `cs-brand-${uid}`;
  const underGradId = `cs-under-${uid}`;
  const solid = TONE_COLORS[tone].markStroke;

  const mainStroke = solid ?? `url(#${gradId})`;
  const underStroke = solid ?? `url(#${underGradId})`;

  return (
    <svg
      viewBox="0 0 120 78"
      fill="none"
      aria-hidden="true"
      focusable="false"
      style={{
        height,
        width: 'auto',
        aspectRatio: '120 / 78',
        display: 'block',
        flexShrink: 0,
      }}
    >
      {!solid && (
        <defs>
          <linearGradient id={gradId} x1="8" y1="68" x2="110" y2="6" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#03795f" />
            <stop offset="52%" stopColor="#12a376" />
            <stop offset="100%" stopColor="#5bddb1" />
          </linearGradient>
          <linearGradient id={underGradId} x1="28" y1="28" x2="90" y2="64" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#056c55" />
            <stop offset="50%" stopColor="#0b8d69" />
            <stop offset="100%" stopColor="#3bc99c" />
          </linearGradient>
        </defs>
      )}
      <path
        d="M 30 29 C 40 29 45 38 51 47 C 57 56 62 65 72 65 A 18 18 0 0 0 87.6 38"
        stroke={underStroke}
        strokeWidth="10.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M 30 29 A 18 18 0 1 0 30 65 C 40 65 45 56 51 47 L 95 15.2"
        stroke={mainStroke}
        strokeWidth="10.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path d="M 110 4 L 82.5 9.5 L 98 29.5 Z" fill={mainStroke} />
    </svg>
  );
}

/** Reusable CareerSync brand logo supporting full, brandmark, and wordmark variants across light and dark surfaces. */
export default function BrandLogo({
  variant = 'full',
  tone = 'light',
  height,
  className,
  style,
  alt,
  decorative = false,
}: BrandLogoProps) {
  const defaultHeight = variant === 'brandmark' ? 28 : variant === 'wordmark' ? 24 : 28;
  const resolvedHeight = height ?? defaultHeight;
  const colors = TONE_COLORS[tone];
  const label = alt ?? t('app.name');

  const fontSize =
    typeof resolvedHeight === 'number'
      ? Math.round(resolvedHeight * (variant === 'wordmark' ? 0.85 : 0.7))
      : `calc(${resolvedHeight} * ${variant === 'wordmark' ? 0.85 : 0.7})`;

  const gap =
    typeof resolvedHeight === 'number'
      ? Math.max(6, Math.round(resolvedHeight * 0.28))
      : `calc(${resolvedHeight} * 0.28)`;

  const a11yProps = decorative
    ? { 'aria-hidden': true as const }
    : { role: 'img' as const, 'aria-label': label };

  if (variant === 'brandmark') {
    return (
      <span
        className={className}
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          lineHeight: 1,
          flexShrink: 0,
          ...style,
        }}
        {...a11yProps}
      >
        <BrandMarkSvg tone={tone} height={resolvedHeight} />
      </span>
    );
  }

  const wordmark = (
    <span
      style={{
        fontFamily: 'var(--font-sans)',
        fontSize,
        fontWeight: 700,
        letterSpacing: '-0.03em',
        lineHeight: 1,
        whiteSpace: 'nowrap',
        userSelect: 'none',
      }}
    >
      <span style={{ color: colors.career }}>Career</span>
      <span style={{ color: colors.sync }}>Sync</span>
    </span>
  );

  if (variant === 'wordmark') {
    return (
      <span
        className={className}
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          lineHeight: 1,
          flexShrink: 0,
          ...style,
        }}
        {...a11yProps}
      >
        {wordmark}
      </span>
    );
  }

  return (
    <span
      className={className}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap,
        lineHeight: 1,
        flexShrink: 0,
        ...style,
      }}
      {...a11yProps}
    >
      <BrandMarkSvg tone={tone} height={resolvedHeight} />
      {wordmark}
    </span>
  );
}
