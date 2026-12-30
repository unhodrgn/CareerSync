import { useId, type KeyboardEvent, type RefObject } from 'react';
import { generatePath, Link } from 'react-router';
import { CheckIcon } from '@/components/common/icons';
import { cx } from '@/components/common/Page';
import ui from '@/components/common/ui.module.css';
import s from '@/components/company/company.module.css';
import { t } from '@/i18n';
import { paths } from '@/routes/paths';
import css from './JobEditor.module.css';
import { MAX_CRITERIA, WEIGHT_TOTAL } from './model';
import { reweighText, type JobEditorState } from './useJobEditor';

/** The bar under the form: status text and actions on step 1, and every confirm (publish, re-weigh, close, delete). */
export function ActionBar({ ed }: { ed: JobEditorState }) {
  const {
    job,
    notice,
    busy,
    confirm,
    setConfirm,
    status,
    published,
    dirty,
    analyzed,
    focus,
    successRef,
    publishRef,
    triggerFor,
    openConfirm,
    askSave,
    askPublish,
    confirmed,
    onConfirmKey,
    onSave,
    onPublish,
    onClose,
    onDelete,
  } = ed;
  return (
    <div className={cx(ui.actionBar, (confirm === 'publish' || confirm === 'weights') && s.actionBarConfirm)}>
      {confirm === 'publish' ? (
        <PublishConfirm
          regionRef={focus.regionRef}
          unsaved={dirty || !job}
          busy={busy !== null}
          onConfirm={confirmed(onPublish)}
          onCancel={() => setConfirm(null)}
          onKeyDown={onConfirmKey}
        />
      ) : confirm === 'weights' ? (
        <div
          ref={focus.regionRef}
          tabIndex={-1}
          role="group"
          aria-labelledby="reweigh-title"
          className={s.confirmBlock}
          onKeyDown={onConfirmKey}
        >
          <p className={s.confirmTitle} id="reweigh-title">
            {t('editor.reweighTitle')}
          </p>
          <p className={s.confirmText}>{reweighText(analyzed, 'confirm')}</p>
          <div className={s.confirmActions}>
            <button type="button" className={cx(ui.btn, ui.quiet)} disabled={busy !== null} onClick={() => setConfirm(null)}>
              {t('common.cancel')}
            </button>
            <button type="button" className={cx(ui.btn, ui.primary)} disabled={busy !== null} onClick={confirmed(onSave)}>
              {t('editor.reweighConfirm')}
            </button>
          </div>
        </div>
      ) : confirm ? (
        <div
          ref={focus.regionRef}
          tabIndex={-1}
          role="group"
          aria-label={t(confirm === 'close' ? 'editor.closeTitle' : 'editor.deleteTitle')}
          className={s.confirmBar}
          onKeyDown={onConfirmKey}
        >
          <span className={ui.actionBarText}>
            <strong>{t(confirm === 'close' ? 'editor.closeTitle' : 'editor.deleteTitle')}</strong>{' '}
            {t(confirm === 'close' ? 'editor.closeBody' : 'editor.deleteBody')}
          </span>
          <button
            type="button"
            className={cx(ui.btn, ui.secondary)}
            disabled={busy !== null}
            onClick={confirm === 'close' ? onClose : onDelete}
          >
            {t(confirm === 'close' ? 'editor.close' : 'editor.deleteConfirm')}
          </button>
          <button type="button" className={cx(ui.btn, ui.quiet)} disabled={busy !== null} onClick={() => setConfirm(null)}>
            {t('common.cancel')}
          </button>
        </div>
      ) : (
        <>
          {/* A live region for every notice except Published, which takes focus and is read once that way */}
          <span className={ui.actionBarText} role={notice === 'editor.published' ? undefined : 'status'}>
            {notice ? (
              <span
                className={ui.done}
                ref={notice === 'editor.published' ? successRef : undefined}
                tabIndex={notice === 'editor.published' ? -1 : undefined}
              >
                <CheckIcon width={16} height={16} />
                {t(notice)}
                {notice === 'editor.published' && job && (
                  <Link to={generatePath(paths.company.applicants, { jobId: String(job.id) })} className={ui.linkTone}>
                    {t('editor.toApplicants')}
                  </Link>
                )}
              </span>
            ) : dirty ? (
              t('editor.unsaved')
            ) : published ? (
              ''
            ) : (
              <span className={css.publishHint}>{t('editor.publishHint', { max: MAX_CRITERIA, total: WEIGHT_TOTAL })}</span>
            )}
          </span>
          {job && status === 'draft' && (
            <button
              ref={triggerFor('delete')}
              type="button"
              className={cx(ui.btn, ui.quiet)}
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
              className={cx(ui.btn, ui.quiet)}
              disabled={busy !== null}
              onClick={() => openConfirm('close')}
            >
              {t('editor.close')}
            </button>
          )}
          <button
            ref={triggerFor('weights')}
            type="button"
            className={cx(ui.btn, published ? ui.primary : ui.secondary)}
            disabled={busy !== null || (!dirty && !!job)}
            onClick={askSave}
          >
            {busy === 'save' ? t('editor.saving') : t('editor.save')}
          </button>
          {!published && (
            <button ref={publishRef} type="button" className={cx(ui.btn, ui.primary)} disabled={busy !== null} onClick={askPublish}>
              {busy === 'publish' ? t('editor.publishing') : t('editor.publish')}
            </button>
          )}
        </>
      )}
    </div>
  );
}

/**
 * The confirm before Publish: what publishing does, the fields that lock and those that stay editable (the form's own
 * labels, so the lists follow the form; backend EDITABLE_AFTER_PUBLISH and the criteria lock), that it cannot be
 * undone, and that unsaved changes are saved with it.
 */
function PublishConfirm({
  regionRef,
  unsaved,
  busy,
  onConfirm,
  onCancel,
  onKeyDown,
}: {
  regionRef: RefObject<HTMLDivElement | null>;
  unsaved: boolean;
  busy: boolean;
  onConfirm: () => void;
  onCancel: () => void;
  onKeyDown: (e: KeyboardEvent) => void;
}) {
  const id = useId();
  const locked = [
    t('editor.titleLabel'),
    t('editor.employment'),
    t('editor.minExperience'),
    t('editor.jd'),
    t('editor.publishLockedCriteria'),
  ];
  const editable = [t('editor.location'), t('editor.deadline'), t('editor.salary'), t('editor.publishEditableWeights')];
  return (
    <div ref={regionRef} tabIndex={-1} role="group" aria-labelledby={`${id}-title`} className={s.confirmBlock} onKeyDown={onKeyDown}>
      <p className={s.confirmTitle} id={`${id}-title`}>
        {t('editor.publishTitle')}
      </p>
      <p className={s.confirmText}>{t('editor.publishBody')}</p>
      <dl className={s.confirmFields}>
        <dt>{t('editor.publishLocked')}</dt>
        <dd>
          <ul className={s.inlineList}>
            {locked.map((f) => (
              <li key={f}>{f}</li>
            ))}
          </ul>
        </dd>
        <dt>{t('editor.publishEditable')}</dt>
        <dd>
          <ul className={s.inlineList}>
            {editable.map((f) => (
              <li key={f}>{f}</li>
            ))}
          </ul>
        </dd>
      </dl>
      <p className={s.confirmText}>
        <strong>{t('editor.publishFinal')}</strong>
        {unsaved && <> {t('editor.publishUnsaved')}</>}
      </p>
      <div className={s.confirmActions}>
        <button type="button" className={cx(ui.btn, ui.quiet)} disabled={busy} onClick={onCancel}>
          {t('common.cancel')}
        </button>
        <button type="button" className={cx(ui.btn, ui.primary)} disabled={busy} onClick={onConfirm}>
          {t('editor.publish')}
        </button>
      </div>
    </div>
  );
}
