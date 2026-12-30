import type { CSSProperties } from 'react';
import { Link } from 'react-router';
import type { ApiState } from '@/api/useApi';
import { AiMark } from '@/components/common/Ai';
import { localizeAiNotice } from '@/components/common/AiNotice';
import { ScoreRing as CategoryRing } from '@/components/common/DesignBlocks';
import { ChevronDownIcon } from '@/components/common/icons';
import { categoryShort } from '@/components/common/Labels';
import { cx } from '@/components/common/Page';
import ui from '@/components/common/ui.module.css';
import { t } from '@/i18n';
import { paths } from '@/routes/paths';
import type { PreferenceOut } from '@/types/preference';
import { BAND_THRESHOLDS, type CategoryScore, type CriterionMatch } from '@/types/recommendation';
import w from '@/styles/workspace.module.css';
import m from './match.module.css';

// Every score display reads data from the API defensively: a field that is missing or null (an older backend, a
// partial response) hides that part of the display and never breaks the page.

/** A displayable score: a finite number from 0 to 100. */
export function isScore(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 100;
}

/** The category scores that can be shown; anything that is not a list of { category, score } is dropped. */
export function validCategories(value: unknown): CategoryScore[] {
  if (!Array.isArray(value)) return [];
  return value.filter((c): c is CategoryScore => c != null && typeof c === 'object' && typeof c.category === 'string' && isScore(c.score));
}

/** The per-criterion scores that can be shown (job detail). */
export function validCriteria(value: unknown): CriterionMatch[] {
  if (!Array.isArray(value)) return [];
  return value.filter((c): c is CriterionMatch => c != null && typeof c === 'object' && typeof c.name === 'string' && isScore(c.score));
}

/**
 * What the seeker's preferences say about the preference score (D15, D46). `unset` only when the preferences API
 * confirms that none of the three fields — locations, employment types, job keywords — is filled (D15 then counts
 * Pref as 100, shown as Not set); `unknown` when the request failed or the answer is malformed, which is never read as
 * "not set" and never shown as 100.
 */
export type PreferenceStatus = 'loading' | 'unset' | 'set' | 'unknown';

export function preferenceStatus(state: ApiState<PreferenceOut | null>): PreferenceStatus {
  if (state.status === 'loading') return 'loading';
  if (state.status === 'error') return 'unknown';
  const lists = [state.data?.locations, state.data?.employment_types, state.data?.job_keywords];
  if (!lists.every((list) => Array.isArray(list))) return 'unknown';
  return lists.some((list) => (list as unknown[]).length > 0) ? 'set' : 'unset';
}

/** The preference score's place on a card or in the breakdown, when it is not a plain number. */
function PreferenceState({ status, ring }: { status: Exclude<PreferenceStatus, 'set'>; ring?: boolean }) {
  if (status === 'loading') return <span className={cx(ui.skeleton, ring ? m.ringSkeleton : m.meterSkeleton)} aria-hidden="true" />;
  return <span className={m.prefState}>{t(status === 'unset' ? 'match.prefUnset' : 'match.prefUnknown')}</span>;
}

/**
 * A score as a ring: the arc is the score out of 100, the number sits inside. `dark` is for the match panel,
 * `light` for cards. The number is visible text, so the ring itself is hidden from assistive tech. Renders nothing
 * without a valid score.
 */
export function ScoreRing({ score, size = 56, tone = 'light' }: { score: unknown; size?: number; tone?: 'light' | 'dark' }) {
  if (!isScore(score)) return null;
  const stroke = size >= 80 ? 5 : 4;
  const r = (size - stroke) / 2;
  const length = 2 * Math.PI * r;
  const offset = length * (1 - score / 100);
  return (
    <span className={m.ring} data-tone={tone} style={{ width: size, height: size }}>
      <svg viewBox={`0 0 ${size} ${size}`} width={size} height={size} aria-hidden="true" focusable="false">
        <circle className={m.ringTrack} cx={size / 2} cy={size / 2} r={r} strokeWidth={stroke} />
        <circle
          className={m.ringArc}
          cx={size / 2}
          cy={size / 2}
          r={r}
          strokeWidth={stroke}
          strokeDasharray={length}
          strokeDashoffset={offset}
          style={{ '--ring-circ': length, '--ring-offset': offset } as CSSProperties}
        />
      </svg>
      {size >= 80 ? (
        // The match score: "87 pts" on screen, "Match score 87 points" for screen readers — a score, not a percentage
        <span className={m.ringValue} data-size="lg">
          <span aria-hidden="true">
            {Math.floor(score)}
            <span className={m.ringUnit}>{t('match.points')}</span>
          </span>
          <span className={ui.visuallyHidden}>{t('match.srScore', { n: Math.floor(score) })}</span>
        </span>
      ) : (
        <span className={m.ringValue} data-size={size >= 48 ? 'sm' : 'xs'}>
          {Math.floor(score)}
          {/* Small rings drop the visible "%" (it would be a 6 px glyph); screen readers still hear it */}
          <span className={ui.visuallyHidden}>{t('match.unit')}</span>
        </span>
      )}
    </span>
  );
}

/**
 * The score per criterion category and the preference score, as a row of small rings (D42). Parts without valid
 * data are left out; with nothing left the breakdown is not shown at all.
 */
export function ScoreBreakdown({
  categories,
  preference,
  prefs,
  hideTitle = false,
}: {
  categories: unknown;
  preference: unknown;
  prefs: PreferenceStatus;
  hideTitle?: boolean;
}) {
  const items = validCategories(categories);
  // A number only when the seeker has preferences; otherwise Not set, a loading mark or Unavailable (D46)
  const showNumber = prefs === 'set' && isScore(preference);
  const hasPreference = isScore(preference);
  if (items.length === 0 && !hasPreference) return null;
  return (
    <div className={m.breakdown}>
      {!hideTitle && (
        <p className={m.breakdownTitle}>
          <AiMark />
          {t('match.breakdown')}
        </p>
      )}
      <ul className={m.breakdownList}>
        {items.map((c) => (
          <li key={c.category} className={m.breakdownItem}>
            <ScoreRing score={c.score} size={44} />
            <span className={m.breakdownLabel}>{categoryShort(c.category)}</span>
          </li>
        ))}
        {hasPreference && (
          <li className={m.breakdownItem}>
            {showNumber ? <ScoreRing score={preference} size={44} /> : prefs !== 'set' && <PreferenceState status={prefs} ring />}
            <span className={m.breakdownLabel}>{t('match.preference')}</span>
          </li>
        )}
      </ul>
      {hasPreference && prefs === 'unset' && <PreferenceUnsetNote />}
    </div>
  );
}

/**
 * With no preference set, D15 counts the preference score as 100 and it goes into the match score: said in words,
 * with the way to set preferences (D46). Shown only when the preferences API confirmed that none is set.
 */
export function PreferenceUnsetNote() {
  return (
    <p className={m.prefNote}>
      {t('match.prefUnsetNote')}{' '}
      <Link to={paths.seeker.preferences} className={m.prefNoteLink}>
        {t('reco.prefs.set')}
      </Link>
    </p>
  );
}

/**
 * The line that goes with every score: it is not a chance of being hired, and weights stay private (D42); with the
 * score guide under it, closed until asked for. On a list, `notice` (the response's own AI_NOTICE, AI rule 6) leads
 * the same caption after the AI pill, so the two disclosures read as one line and wrap naturally when narrow.
 */
export function ScoreNote({ notice }: { notice?: string }) {
  return (
    <div className={m.noteBlock}>
      {notice ? (
        <p className={m.noticeLine}>
          <AiMark />
          <span>
            {localizeAiNotice(notice)} {t('match.disclaimer')}
          </span>
        </p>
      ) : (
        <p className={m.note}>{t('match.disclaimer')}</p>
      )}
      <ScoreGuide />
    </div>
  );
}

/**
 * "How to read the scores" as a native disclosure (keyboard and screen readers get it for free). It
 * explains the parts in general — the band thresholds (D16), category scores as plain means (D42), the preference
 * score (D15, D46), what stays private — and never one particular number, since the reasons behind a criterion's
 * score are not shown to seekers (D42).
 */
export function ScoreGuide() {
  const { veryGood, good, reference } = BAND_THRESHOLDS;
  return (
    <details className={m.guide}>
      <summary className={m.guideToggle}>
        {t('match.guide.title')}
        <ChevronDownIcon width={14} height={14} />
      </summary>
      <ul className={m.guideList}>
        <li>{t('match.guide.match')}</li>
        <li>{t('match.guide.bands', { high: veryGood, mid: good, low: reference, highBelow: veryGood - 1, midBelow: good - 1 })}</li>
        <li>{t('match.guide.categories')}</li>
        <li>{t('match.guide.preference')}</li>
        <li>{t('match.guide.private')}</li>
      </ul>
    </details>
  );
}

/** Category scores in equal cells across a job card. */
export function CategoryCells({ categories }: { categories: CategoryScore[] }) {
  if (categories.length === 0) return null;
  return (
    <div className={w.recoScores} role="group" aria-label={t('m6.jobs.categoryFit')}>
      {categories.map((cat) => (
        <div key={cat.category} className={w.recoScore}>
          <CategoryRing score={cat.score} size={36} stroke={3} unit="" colorMode="emerald" />
          <span>{categoryShort(cat.category)}</span>
        </div>
      ))}
    </div>
  );
}
