import { useEffect, type RefObject } from 'react';

/** While `open`, a press outside `ref` or the Escape key calls `close` (the shell's notification and account popovers). */
export function useDismiss(open: boolean, ref: RefObject<HTMLElement | null>, close: () => void) {
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) close();
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
    };
    document.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
    // close is a fresh closure each render; the listeners only need to follow `open`
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
}
