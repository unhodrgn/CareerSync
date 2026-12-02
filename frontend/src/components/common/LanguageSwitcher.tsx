import { useEffect, useRef, useState } from 'react';
import { CheckIcon, ChevronDownIcon, GlobeIcon } from '@/components/common/icons';
import { LOCALE_META, SUPPORTED_LOCALES, t, useLocale, type Locale } from '@/i18n';
import s from './LanguageSwitcher.module.css';

interface LanguageSwitcherProps {
  /** Visual styling variant matching the host header surface. */
  variant?: 'app' | 'landing';
  /** Optional callback fired right before opening the dropdown (e.g. to close sibling popovers). */
  onBeforeOpen?: () => void;
}

/** Compact header dropdown for switching interface language (EN / KO / VI) with localStorage persistence. */
export default function LanguageSwitcher({ variant = 'app', onBeforeOpen }: LanguageSwitcherProps) {
  const { locale, setLocale } = useLocale();
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const current = LOCALE_META[locale];

  const onToggle = () => {
    if (!open) onBeforeOpen?.();
    setOpen((prev) => !prev);
  };

  const onSelect = (next: Locale) => {
    setLocale(next);
    setOpen(false);
    triggerRef.current?.focus();
  };

  return (
    <div ref={wrapRef} className={s.wrap}>
      <button
        ref={triggerRef}
        type="button"
        className={variant === 'landing' ? `${s.trigger} ${s.landing}` : s.trigger}
        aria-label={t('locale.switchAria', { current: current.nativeLabel })}
        title={t('locale.label')}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={onToggle}
      >
        <GlobeIcon width={15} height={15} className={s.globe} />
        <span className={s.code}>{current.shortLabel}</span>
        <ChevronDownIcon width={13} height={13} className={open ? `${s.chevron} ${s.chevronOpen}` : s.chevron} />
      </button>

      {open && (
        <div className={s.menu} role="menu" aria-label={t('locale.label')}>
          {SUPPORTED_LOCALES.map((code) => {
            const meta = LOCALE_META[code];
            const active = code === locale;
            return (
              <button
                key={code}
                type="button"
                role="menuitemradio"
                aria-checked={active}
                lang={code}
                className={active ? `${s.item} ${s.itemActive}` : s.item}
                onClick={() => onSelect(code)}
              >
                <span className={s.itemText}>
                  <span className={s.itemCode}>{meta.shortLabel}</span>
                  <span className={s.itemNative}>{meta.nativeLabel}</span>
                </span>
                {active && <CheckIcon width={15} height={15} className={s.check} />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
