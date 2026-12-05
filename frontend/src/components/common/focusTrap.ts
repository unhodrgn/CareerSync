import { useEffect, useRef } from 'react';

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** The visible items Tab can reach inside `container` (hidden ones have no offsetParent). */
function focusables(container: HTMLElement) {
  return Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((el) => el.offsetParent !== null);
}

/** Keeps Tab and Shift+Tab inside `container` (a modal dialog or drawer): from either end focus wraps to the other. */
export function trapTab(e: KeyboardEvent, container: HTMLElement) {
  if (e.key !== 'Tab') return;
  const items = focusables(container);
  if (items.length === 0) {
    e.preventDefault();
    return;
  }
  const active = document.activeElement as HTMLElement | null;
  const inside = active !== null && container.contains(active);
  const i = active ? items.indexOf(active) : -1;
  if (e.shiftKey && (!inside || i <= 0)) {
    e.preventDefault();
    items[items.length - 1].focus();
  } else if (!e.shiftKey && (!inside || i === items.length - 1)) {
    e.preventDefault();
    items[0].focus();
  }
}

/**
 * Focus for a modal that is mounted while open: focus moves to its first item, Tab stays inside, Escape calls `onClose`, and
 * focus returns to whatever had it before (the button that opened it) when the modal goes away. Put the ref on the dialog.
 */
export function useModalFocus<T extends HTMLElement>(onClose: () => void) {
  const ref = useRef<T>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    const dialog = ref.current;
    if (dialog) (focusables(dialog)[0] ?? dialog).focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeRef.current();
      else if (ref.current) trapTab(e, ref.current);
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      opener?.focus();
    };
  }, []);

  return ref;
}
