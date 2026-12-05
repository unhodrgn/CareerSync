import { Link } from 'react-router';
import { PlusIcon } from '@/components/common/icons';
import { onTabListKey } from '@/components/common/tabKeys';
import { t } from '@/i18n';
import { paths } from '@/routes/paths';
import w from '@/styles/workspace.module.css';
import css from './JobEditor.module.css';
import { MAX_CRITERIA, SEGMENT_COLORS, WEIGHT_TOTAL, type StudioBarProps } from './model';
import type { JobEditorState } from './useJobEditor';

/** The bar above the editor: job switcher (criteria studio), the two steps, and the weights as one stacked bar. */
export function StudioBar({ ed, studioBar }: { ed: JobEditorState; studioBar?: StudioBarProps }) {
  const { rows, step, setStep, total } = ed;
  return (
    <section className={w.filterCard} aria-label={t('editor.weights.title')}>
      <div className={`${w.rowBetween} ${w.filterCardHead}`}>
        {studioBar && studioBar.items.length > 0 && (
          <select
            className={w.jobSelect}
            aria-label={t('m6.editor.selectJobAria')}
            value={studioBar.selectedId ?? ''}
            onChange={(e) => studioBar.onSelect(Number(e.target.value))}
          >
            {studioBar.items.map((j) => (
              <option key={j.id} value={j.id}>
                {j.title} ({t(`jobStatus.${j.status}`)})
              </option>
            ))}
          </select>
        )}

        <div className={w.stepper} role="tablist" onKeyDown={onTabListKey} aria-label={t('m6.editor.stepAria')}>
          <button
            type="button"
            role="tab"
            aria-selected={step === 'details'}
            tabIndex={step === 'details' ? 0 : -1}
            className={step === 'details' ? w.stepBtnActive : w.stepBtn}
            onClick={() => setStep('details')}
          >
            {t('m6.editor.step1')}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={step === 'criteria'}
            tabIndex={step === 'criteria' ? 0 : -1}
            className={step === 'criteria' ? w.stepBtnActive : w.stepBtn}
            onClick={() => setStep('criteria')}
          >
            {t('m6.editor.step2')}
            <span className={total === WEIGHT_TOTAL && rows.length > 0 ? w.pillMetaTag : w.pillMetaGray}>{total}%</span>
          </button>
        </div>

        {studioBar && (
          <Link to={paths.company.jobNew} className={w.btnEmerald}>
            <PlusIcon width={15} height={15} /> {t('m6.editor.newDraft')}
          </Link>
        )}
      </div>

      <div className={w.stackSm}>
        <div className={w.rowBetween}>
          <div className={w.flexRow}>
            <strong className={w.sectionTitleSm}>{t('m6.editor.weightBarTitle')}</strong>
            <span className={w.mutedCaption}>{t('m6.editor.weightCount', { n: rows.length, max: MAX_CRITERIA })}</span>
          </div>
          <span className={total === WEIGHT_TOTAL ? w.pillMetaTag : w.pillMetaBlue}>
            {total}% / {WEIGHT_TOTAL}%
          </span>
        </div>
        {rows.length > 0 && (
          <div className={w.weightTrackBar}>
            {rows.map((r, idx) => {
              const pct = Math.max(0, Number(r.weight) || 0);
              if (pct === 0) return null;
              return (
                <div
                  key={r.key}
                  title={`C${idx + 1} ${r.name || t('m6.editor.criterionFallback', { n: idx + 1 })}: ${pct}%`}
                  className={css.segment}
                  style={{ width: `${pct}%`, background: SEGMENT_COLORS[idx % SEGMENT_COLORS.length] }}
                />
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
