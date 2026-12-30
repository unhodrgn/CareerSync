import { useEffect, useId, useRef, type RefObject } from 'react';
import { useBlocker } from 'react-router';
import { cx } from '@/components/common/Page';
import ui from '@/components/common/ui.module.css';
import { t } from '@/i18n';
import s from './UnsavedGuard.module.css';

/**
 * Asks before a page with unsaved changes is left: a dialog for links inside the app and Back, the browser's own question
 * for a reload or a closed tab. Rendered by the form; one per page. `leaving` lets the form's own navigation pass (after
 * a save or a delete).
 */
export function UnsavedGuard({ when, leaving }: { when: boolean; leaving?: RefObject<boolean> }) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const stayRef = useRef<HTMLButtonElement>(null);
  const blocker = useBlocker(
    ({ currentLocation: a, nextLocation: b }) =>
      when &&
      !leaving?.current &&
      // Other query changes stay on the page; `jobId` opens another job in the criteria studio
      (a.pathname !== b.pathname || new URLSearchParams(a.search).get('jobId') !== new URLSearchParams(b.search).get('jobId')),
  );
  const blocked = blocker.state === 'blocked';

  useEffect(() => {
    if (!when) return;
    const onUnload = (event: BeforeUnloadEvent) => {
      if (!leaving?.current) event.preventDefault();
    };
    window.addEventListener('beforeunload', onUnload);
    return () => window.removeEventListener('beforeunload', onUnload);
  }, [when, leaving]);

  useEffect(() => {
    if (!blocked) return dialog.current?.close();
    dialog.current?.showModal();
    // Enter keeps the changes
    stayRef.current?.focus();
  }, [blocked]);

  return (
    <dialog
      ref={dialog}
      className={s.dialog}
      aria-labelledby={`${id}-title`}
      aria-describedby={`${id}-body`}
      onCancel={(event) => {
        event.preventDefault();
        blocker.reset?.();
      }}
    >
      <h2 id={`${id}-title`} className={s.title}>
        {t('unsaved.title')}
      </h2>
      <p id={`${id}-body`} className={s.body}>
        {t('unsaved.body')}
      </p>
      <div className={s.actions}>
        <button type="button" className={cx(ui.btn, ui.secondary)} onClick={() => blocker.proceed?.()}>
          {t('unsaved.leave')}
        </button>
        <button ref={stayRef} type="button" className={cx(ui.btn, ui.primary)} onClick={() => blocker.reset?.()}>
          {t('unsaved.stay')}
        </button>
      </div>
    </dialog>
  );
}
