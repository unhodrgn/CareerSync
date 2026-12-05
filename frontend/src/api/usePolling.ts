import { useEffect } from 'react';

/**
 * While `active` (e.g. some AI evaluation is still pending), calls `refresh` every `intervalMs` while the tab is visible, and gives up
 * after `maxMs` so a stuck evaluation does not poll forever (the page's Refresh button stays). `refresh` must be stable (useCallback).
 */
export function usePolling(active: boolean, refresh: () => void, intervalMs = 5000, maxMs = 10 * 60 * 1000) {
  useEffect(() => {
    if (!active) return;
    const started = Date.now();
    const timer = window.setInterval(() => {
      if (Date.now() - started > maxMs) window.clearInterval(timer);
      else if (document.visibilityState === 'visible') refresh();
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [active, refresh, intervalMs, maxMs]);
}
