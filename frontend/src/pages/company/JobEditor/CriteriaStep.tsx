import { generatePath, Link } from 'react-router';
import { AiBusy, AiMark } from '@/components/common/Ai';
import { AlertIcon, CheckIcon, ChevronLeftIcon, PlusIcon } from '@/components/common/icons';
import { cx } from '@/components/common/Page';
import { InlineError } from '@/components/common/States';
import ui from '@/components/common/ui.module.css';
import CriteriaSuggestions from '@/components/company/CriteriaSuggestions';
import s from '@/components/company/company.module.css';
import { t } from '@/i18n';
import { paths } from '@/routes/paths';
import w from '@/styles/workspace.module.css';
import { CriterionRow } from './CriterionRow';
import css from './JobEditor.module.css';
import { MAX_CRITERIA, SEGMENT_COLORS, WEIGHT_TOTAL } from './model';
import { reweighText, type JobEditorState } from './useJobEditor';

/** Step 2: the criteria rows and weights, AI suggestions, save, and the publish / close / delete buttons. */
export function CriteriaStep({ ed }: { ed: JobEditorState }) {
  const {
    job,
    rows,
    rowErrors,
    hits,
    totalError,
    notice,
    busy,
    setStep,
    status,
    closed,
    published,
    basicsLocked,
    dirty,
    analyzed,
    reweighRisk,
    total,
    analysis,
    setAnalysis,
    successRef,
    publishRef,
    triggerFor,
    openConfirm,
    updateRow,
    addRow,
    addAll,
    removeRow,
    discardChanges,
    balanceWeights,
    checkRow,
    askSave,
    askPublish,
    onAnalyze,
  } = ed;
  return (
    <>
      <section className={w.card} aria-labelledby="criteria-title">
        <div className={s.sectionHead}>
          <div>
            <h2 id="criteria-title" className={ui.panelTitle}>
              {t('editor.criteria')}
              <span className={ui.count}>
                {rows.length}/{MAX_CRITERIA}
              </span>
            </h2>
            <p className={cx(ui.caption, css.leadCaption)}>{t('editor.criteriaLead')}</p>
            {/* Always in the DOM so the warning is announced when it appears */}
            <div role="status" className={s.reweighNote}>
              {reweighRisk && (
                <p className={ui.notice}>
                  <AlertIcon width={16} height={16} />
                  {reweighText(analyzed, 'warning')}
                </p>
              )}
            </div>
          </div>
          {!basicsLocked && (
            <div className={cx(w.flexRow, css.wrap)}>
              <button
                type="button"
                className={cx(ui.btn, ui.secondary, ui.small)}
                onClick={() => addRow()}
                disabled={rows.length >= MAX_CRITERIA}
              >
                <PlusIcon width={15} height={15} />
                {t('editor.criterion.add')}
              </button>
              {!analysis && (
                <button type="button" className={cx(ui.btn, ui.secondary, ui.small)} disabled={busy !== null} onClick={onAnalyze}>
                  {/* The button asks the AI for criteria */}
                  <AiMark />
                  {busy === 'analyze' ? t('editor.suggest.running') : t('editor.suggest')}
                </button>
              )}
            </div>
          )}
        </div>
        {busy === 'analyze' && (
          <div className={css.busyRow}>
            <AiBusy>{t('ai.working.suggest')}</AiBusy>
          </div>
        )}

        {rows.length === 0 ? (
          <p className={ui.caption}>{t('editor.criteriaEmpty')}</p>
        ) : (
          <>
            <div className={s.critHeader} data-locked={basicsLocked ? 'true' : undefined} aria-hidden="true">
              <span>#</span>
              <span>{t('editor.criterion.name')}</span>
              <span>{t('editor.criterion.category')}</span>
              <span className={s.critHeaderWeight}>{t('editor.criterion.weight')}</span>
              {!basicsLocked && <span />}
            </div>
            <ul className={s.critList}>
              {rows.map((r, i) => (
                <CriterionRow
                  key={r.key}
                  index={i}
                  color={SEGMENT_COLORS[i % SEGMENT_COLORS.length]}
                  row={r}
                  locked={basicsLocked}
                  weightLocked={closed}
                  error={rowErrors[r.key]}
                  hits={hits[r.key] ?? []}
                  onChange={(patch) => updateRow(r.key, patch)}
                  onBlurCheck={() => checkRow(r)}
                  onRemove={() => removeRow(r.key)}
                />
              ))}
            </ul>
          </>
        )}

        <div className={s.critFoot}>
          {closed ? (
            <span />
          ) : (
            <div className={cx(w.flexRow, css.wrap)}>
              <button
                ref={triggerFor('weights')}
                type="button"
                className={cx(ui.btn, published ? ui.primary : ui.secondary, ui.small)}
                disabled={busy !== null || (!dirty && !!job)}
                onClick={askSave}
              >
                {busy === 'save' ? t('editor.saving') : t('editor.save')}
              </button>
              <button type="button" className={cx(ui.btn, ui.quiet, ui.small)} disabled={busy !== null || !dirty} onClick={discardChanges}>
                {t('common.cancel')}
              </button>
              {notice && (
                <span
                  className={ui.done}
                  ref={notice === 'editor.published' ? successRef : undefined}
                  tabIndex={notice === 'editor.published' ? -1 : undefined}
                  role={notice === 'editor.published' ? undefined : 'status'}
                >
                  <CheckIcon width={15} height={15} />
                  {t(notice)}
                  {notice === 'editor.published' && job && (
                    <Link to={generatePath(paths.company.applicants, { jobId: String(job.id) })} className={ui.linkTone}>
                      {t('editor.toApplicants')}
                    </Link>
                  )}
                </span>
              )}
            </div>
          )}
          <div className={s.total}>
            {!closed && rows.length > 0 && total !== WEIGHT_TOTAL && (
              <button type="button" className={cx(ui.btn, ui.secondary, ui.small)} onClick={balanceWeights}>
                {t('m6.editor.balance100')}
              </button>
            )}
            <span>{t('editor.total')}</span>
            <span className={s.totalValue} data-off={rows.length > 0 && total !== WEIGHT_TOTAL ? true : undefined}>
              {total} / {WEIGHT_TOTAL}
            </span>
          </div>
        </div>
        {totalError && (
          <div className={css.totalError}>
            <InlineError>{t('editor.totalError', { n: total })}</InlineError>
          </div>
        )}

        {analysis && (
          <CriteriaSuggestions
            result={analysis}
            existing={rows.map((r) => r.name)}
            full={rows.length >= MAX_CRITERIA}
            onClose={() => setAnalysis(null)}
            onAdd={(c) => addRow({ name: c.name, description: c.description, category: c.category, weight: String(c.weight) })}
            onAddAll={addAll}
          />
        )}
      </section>

      <div className={w.stepFoot}>
        <button type="button" className={w.btnOutline} onClick={() => setStep('details')}>
          <ChevronLeftIcon width={15} height={15} />
          {t('m6.editor.prevStep')}
        </button>
        {!closed && (
          <div className={cx(w.flexRow, css.wrap)}>
            {job && status === 'draft' && (
              <button
                ref={triggerFor('delete')}
                type="button"
                className={cx(ui.btn, ui.quiet, ui.small)}
                disabled={busy !== null}
                onClick={() => openConfirm('delete')}
              >
                {t('editor.delete')}
              </button>
            )}
            {published && (
              <button
                ref={triggerFor('close')}
                type="button"
                className={cx(ui.btn, ui.quiet, ui.small)}
                disabled={busy !== null}
                onClick={() => openConfirm('close')}
              >
                {t('editor.close')}
              </button>
            )}
            {!published && (
              <button
                ref={publishRef}
                type="button"
                className={cx(ui.btn, ui.primary, ui.small)}
                disabled={busy !== null}
                onClick={askPublish}
              >
                {busy === 'publish' ? t('editor.publishing') : t('editor.publish')}
              </button>
            )}
          </div>
        )}
      </div>
    </>
  );
}
