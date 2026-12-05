import { useState } from 'react';
import { useModalFocus } from '@/components/common/focusTrap';
import { CheckIcon, ClipboardIcon, ShieldLockIcon, XIcon } from '@/components/common/icons';
import { cx } from '@/components/common/Page';
import s from '@/components/seeker/seeker.module.css';
import { t, type MessageKey } from '@/i18n';
import w from '@/styles/workspace.module.css';
import type { CvOut } from '@/types/cv';
import css from './Cv.module.css';

const MASKED: Record<string, MessageKey> = {
  name: 'masked.name',
  email: 'masked.email',
  phone: 'masked.phone',
  url: 'masked.url',
  rrn: 'masked.rrn',
  birth: 'masked.birth',
  address: 'masked.address',
};

/** The kinds of personal details masked in a CV, as words ("Email, Phone number"); unknown kinds as they come. */
export function maskedKindsLabel(kinds: string[]): string {
  return kinds.map((k) => (MASKED[k] ? t(MASKED[k]) : k)).join(', ');
}

/** The masked text of the uploaded PDF (what scoring reads), with a copy button. */
export function OriginalCvContent({ cv, onClose }: { cv: CvOut; onClose: () => void }) {
  const [copied, setCopied] = useState(false);
  const text = cv.masked_text?.trim() ?? '';
  const maskedKinds = maskedKindsLabel(cv.masked_kinds);

  const copy = async () => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard API unavailable in non-secure contexts
    }
  };

  return (
    <>
      <div className={s.originalHead}>
        <div className={css.minW0}>
          <h2 className={s.originalTitle}>{t('m6.cv.originalTitle')}</h2>
          <p className={s.originalMeta}>{t('m6.cv.originalMeta', { file: cv.file_name, pages: cv.pages })}</p>
        </div>
        <div className={s.originalActions}>
          {text && (
            <button type="button" className={cx(w.btnOutline, w.btnSm)} onClick={() => void copy()}>
              {copied ? <CheckIcon width={14} height={14} /> : <ClipboardIcon width={14} height={14} />}
              {copied ? t('m6.cv.copied') : t('m6.cv.copyText')}
            </button>
          )}
          <button type="button" className={s.originalClose} onClick={onClose} aria-label={t('common.close')}>
            <XIcon width={15} height={15} />
          </button>
        </div>
      </div>

      <div className={s.originalNotice}>
        <ShieldLockIcon width={15} height={15} />
        <span>{maskedKinds ? t('m6.cv.originalPrivacy', { kinds: maskedKinds }) : t('m6.cv.originalPrivacyNone')}</span>
      </div>

      <div className={s.originalBody}>
        {text ? <pre className={s.originalPre}>{text}</pre> : <p className={css.originalEmpty}>{t('m6.cv.originalEmpty')}</p>}
      </div>
    </>
  );
}

export function OriginalCvDrawer({ cv, onClose }: { cv: CvOut; onClose: () => void }) {
  const ref = useModalFocus<HTMLDivElement>(onClose);

  return (
    <div
      ref={ref}
      className={s.originalBackdrop}
      role="dialog"
      aria-modal="true"
      aria-label={t('m6.cv.originalTitle')}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className={s.originalDrawer}>
        <OriginalCvContent cv={cv} onClose={onClose} />
      </div>
    </div>
  );
}
