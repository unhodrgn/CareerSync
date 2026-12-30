import { AlertIcon, TrashIcon } from '@/components/common/icons';
import { categoryShort, CategoryTag } from '@/components/common/Labels';
import { cx } from '@/components/common/Page';
import { InlineError } from '@/components/common/States';
import ui from '@/components/common/ui.module.css';
import s from '@/components/company/company.module.css';
import { t, type MessageKey } from '@/i18n';
import w from '@/styles/workspace.module.css';
import { CATEGORIES, type Category, type GuardrailHit } from '@/types/criteria';
import css from './JobEditor.module.css';
import type { Row } from './model';

// Each data/blocklist.yaml rule's reason in the UI language (D99); a rule missing here shows the backend's English reason
const RULE_TEXT: Partial<Record<string, MessageKey>> = {
  'physical.height': 'guardrail.physical.height',
  'physical.weight': 'guardrail.physical.weight',
  'physical.appearance': 'guardrail.physical.appearance',
  'origin.region': 'guardrail.origin.region',
  'marital.status': 'guardrail.marital.status',
  'wealth.assets': 'guardrail.wealth.assets',
  'family.background': 'guardrail.family.background',
  gender: 'guardrail.gender',
  age: 'guardrail.age',
  'military.service': 'guardrail.military.service',
  religion: 'guardrail.religion',
  'health.disability': 'guardrail.health.disability',
  'school.prestige': 'guardrail.school.prestige',
};

const ruleReason = (hit: GuardrailHit) => {
  const key = RULE_TEXT[hit.rule_id];
  return key ? t(key) : hit.reason;
};

export function CriterionRow({
  index,
  color,
  row,
  locked,
  weightLocked,
  error,
  hits,
  onChange,
  onBlurCheck,
  onRemove,
}: {
  index: number;
  color: string;
  row: Row;
  /** Published: name, category and description are fixed; only the weight changes. */
  locked: boolean;
  weightLocked: boolean;
  error?: string;
  hits: GuardrailHit[];
  onChange: (patch: Partial<Row>) => void;
  onBlurCheck: () => void;
  onRemove: () => void;
}) {
  const invalid = Boolean(error) || hits.length > 0;
  const pct = Math.max(0, Math.min(100, Number(row.weight) || 0));

  if (weightLocked) {
    return (
      <li className={s.crit} data-locked="true">
        <span className={s.critIdxCol}>
          <span className={s.critDot} style={{ background: color }} aria-hidden="true" />
          <span className={s.critIndex}>{index + 1}</span>
        </span>
        <div className={css.minW0}>
          <div className={s.critReadOnlyName}>{row.name}</div>
          {row.description.trim() && <p className={cx(ui.caption, css.critDesc)}>{row.description}</p>}
        </div>
        <div>
          <CategoryTag category={row.category} quiet />
        </div>
        <div className={s.critReadOnlyBar}>
          <span className={s.critReadOnlyTrack} aria-hidden="true">
            <span className={s.critReadOnlyFill} style={{ width: `${pct}%`, background: color }} />
          </span>
          <strong className={s.critReadOnlyPct}>{pct}%</strong>
        </div>
      </li>
    );
  }

  return (
    <li className={s.crit} data-locked={locked ? 'true' : undefined}>
      <span className={s.critIdxCol}>
        <span className={s.critDot} style={{ background: color }} aria-hidden="true" />
        <span className={s.critIndex}>{index + 1}</span>
      </span>
      <label className={ui.field}>
        <span className={ui.visuallyHidden}>{t('editor.criterion.name')}</span>
        <input
          className={ui.input}
          value={row.name}
          maxLength={50}
          readOnly={locked}
          placeholder={locked ? undefined : t('editor.criterion.name')}
          aria-invalid={invalid || undefined}
          aria-describedby={!hits.length && error ? `crit-error-${row.key}` : undefined}
          onChange={(e) => onChange({ name: e.target.value })}
          onBlur={onBlurCheck}
        />
      </label>
      <label className={ui.field}>
        <span className={ui.visuallyHidden}>{t('editor.criterion.category')}</span>
        <select
          className={ui.select}
          value={row.category}
          disabled={locked}
          onChange={(e) => onChange({ category: e.target.value as Category })}
        >
          {CATEGORIES.map((x) => (
            <option key={x} value={x}>
              {categoryShort(x)}
            </option>
          ))}
        </select>
      </label>
      <label className={cx(ui.field, s.weight)}>
        <span className={ui.visuallyHidden}>{t('editor.criterion.weight')}</span>
        <input
          type="range"
          min={1}
          max={100}
          value={Math.max(1, Math.min(100, Number(row.weight) || 1))}
          disabled={weightLocked}
          aria-label={t('m6.editor.weightSliderAria', {
            name: row.name || t('m6.editor.criterionFallback', { n: index + 1 }),
          })}
          onChange={(e) => onChange({ weight: e.target.value })}
          className={w.weightRange}
        />
        <span className={s.weightInputWrap}>
          <input
            className={ui.input}
            type="number"
            min={1}
            max={100}
            value={row.weight}
            readOnly={weightLocked}
            onChange={(e) => onChange({ weight: e.target.value })}
          />
          <span aria-hidden="true">%</span>
        </span>
      </label>
      {!locked && (
        <button
          type="button"
          className={cx(ui.btn, ui.quiet, ui.small, ui.iconOnly, css.removeBtn)}
          aria-label={t('editor.criterion.remove', { name: row.name || String(index + 1) })}
          onClick={onRemove}
        >
          <TrashIcon width={16} height={16} />
        </button>
      )}
      {(!locked || row.description.trim()) && (
        <label className={cx(ui.field, s.critWide)}>
          <span className={ui.visuallyHidden}>{t('editor.criterion.description')}</span>
          <input
            className={ui.input}
            value={row.description}
            maxLength={500}
            readOnly={locked}
            placeholder={locked ? undefined : t('editor.criterion.descriptionPlaceholder')}
            onChange={(e) => onChange({ description: e.target.value })}
            onBlur={onBlurCheck}
          />
          {row.category === 'education' && !error && !locked && <span className={ui.hint}>{t('editor.criterion.educationHint')}</span>}
        </label>
      )}
      {hits.length > 0 && (
        <div className={cx(ui.blocked, s.critWide)} role="alert">
          <strong>
            <AlertIcon width={15} height={15} />
            {t('editor.blocked')}
          </strong>
          {hits.map((h, i) => (
            <span key={i}>
              {ruleReason(h)} {t('editor.blockedMatched', { text: h.matched })}
              {h.law_ref && <span className={ui.blockedLaw}> · {t('editor.blockedLaw', { law: h.law_ref })}</span>}
            </span>
          ))}
        </div>
      )}
      {!hits.length && error && (
        <span className={s.critWide} id={`crit-error-${row.key}`}>
          <InlineError>{error}</InlineError>
        </span>
      )}
    </li>
  );
}
