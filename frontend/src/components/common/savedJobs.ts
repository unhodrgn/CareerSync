import { useCallback, useEffect, useState } from 'react';

const KEY = 'careersync:saved-jobs:v1';

function readIds(): number[] {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((v): v is number => typeof v === 'number') : [];
  } catch {
    return [];
  }
}

/** Client-side saved job IDs (persisted in localStorage so bookmarks work smoothly during demos). */
export function useSavedJobs() {
  const [ids, setIds] = useState<number[]>(() => readIds());

  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === KEY) setIds(readIds());
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const toggle = useCallback((jobId: number) => {
    setIds((prev) => {
      const next = prev.includes(jobId) ? prev.filter((id) => id !== jobId) : [jobId, ...prev];
      try {
        localStorage.setItem(KEY, JSON.stringify(next));
      } catch {
        // Ignore storage quota errors
      }
      return next;
    });
  }, []);

  const isSaved = useCallback((jobId: number) => ids.includes(jobId), [ids]);

  return { savedIds: ids, toggleSave: toggle, isSaved };
}
