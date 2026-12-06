import { useEffect, useRef, useState } from 'react';
import { trapTab } from '@/components/common/focusTrap';

/**
 * The mobile navigation drawer: opening moves focus to its close button and keeps Tab inside the sidebar, Escape closes
 * it, and closing returns focus to the menu button.
 */
export function useDrawer() {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const sidebarRef = useRef<HTMLElement>(null);
  const drawerCloseRef = useRef<HTMLButtonElement>(null);
  const mobileMenuBtnRef = useRef<HTMLButtonElement>(null);
  const wasDrawerOpen = useRef(false);

  useEffect(() => {
    if (drawerOpen) {
      wasDrawerOpen.current = true;
      drawerCloseRef.current?.focus();
    } else if (wasDrawerOpen.current) {
      wasDrawerOpen.current = false;
      mobileMenuBtnRef.current?.focus();
    }
  }, [drawerOpen]);

  useEffect(() => {
    if (!drawerOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setDrawerOpen(false);
        return;
      }
      if (sidebarRef.current) trapTab(e, sidebarRef.current);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [drawerOpen]);

  return { drawerOpen, setDrawerOpen, sidebarRef, drawerCloseRef, mobileMenuBtnRef };
}
