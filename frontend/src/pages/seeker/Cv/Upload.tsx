import { useRef, useState, type DragEvent } from 'react';
import { Link, useLocation } from 'react-router';
import { errorCode, errorText } from '@/api/errors';
import { consentPath } from '@/auth/AuthContext';
import { AiBusy } from '@/components/common/Ai';
import { UploadIcon } from '@/components/common/icons';
import { cx } from '@/components/common/Page';
import { InlineError, Loading } from '@/components/common/States';
import ui from '@/components/common/ui.module.css';
import s from '@/components/seeker/seeker.module.css';
import { t } from '@/i18n';
import w from '@/styles/workspace.module.css';
import css from './Cv.module.css';
import { carriesFiles } from './useCvUpload';

export function UploadError({ error }: { error: unknown }) {
  const location = useLocation();
  return (
    <InlineError>
      {errorText(error)}{' '}
      {errorCode(error) === 'AI_CONSENT_REQUIRED' && <Link to={consentPath(location.pathname)}>{t('shell.withdrawnAction')}</Link>}
    </InlineError>
  );
}

/** No CV yet: pick or drop one PDF. */
export function Upload({ onPick, onDropFiles, error }: { onPick: () => void; onDropFiles: (files: File[]) => void; error: unknown }) {
  const [over, setOver] = useState(false);
  const depth = useRef(0);
  const leave = () => ((depth.current = 0), setOver(false));
  const drag = {
    onDragEnter: (e: DragEvent) => {
      if (!carriesFiles(e)) return;
      e.preventDefault();
      depth.current += 1;
      setOver(true);
    },
    onDragOver: (e: DragEvent) => {
      if (!carriesFiles(e)) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
    },
    onDragLeave: (e: DragEvent) => {
      if (!carriesFiles(e)) return;
      depth.current = Math.max(0, depth.current - 1);
      if (depth.current === 0) setOver(false);
    },
    onDrop: (e: DragEvent) => {
      if (!carriesFiles(e)) return;
      e.preventDefault();
      leave();
      onDropFiles(Array.from(e.dataTransfer.files));
    },
  };
  return (
    <section className={cx(s.dropzone, s.cvColumn)} data-over={over || undefined} {...drag}>
      <span className={s.dropIcon}>
        <UploadIcon width={22} height={22} />
      </span>
      <p className={ui.emptyTitle}>{over ? t('cv.upload.drop') : t('cv.upload.title')}</p>
      <p className={ui.emptyBody}>{t('cv.upload.body')}</p>
      <button type="button" className={w.btnEmerald} onClick={onPick}>
        {t('cv.upload.pick')}
      </button>
      <p className={s.dropHint}>{t('cv.upload.dropHint')}</p>
      {error != null && <UploadError error={error} />}
      <p className={ui.caption}>
        {t('cv.upload.limits')}
        <br />
        {t('cv.upload.mask')} {t('cv.upload.consent')}
      </p>
    </section>
  );
}

export function Processing() {
  return (
    <section className={cx(ui.panel, s.cvColumn)} aria-busy="true">
      <AiBusy>{t('cv.processing')}</AiBusy>
      <div className={css.processingRows}>
        <Loading rows={5} panel={false} />
      </div>
    </section>
  );
}
