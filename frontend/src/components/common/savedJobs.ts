import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '@/auth/AuthContext';

const KEY_PREFIX = 'careersync:saved-jobs:v1';

function storageKeyFor(userId: number | undefined): string {
  return userId ? `${KEY_PREFIX}:${userId}` : `${KEY_PREFIX}:guest`;
}

function readIds(key: string): number[] {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((v): v is number => typeof v === 'number') : [];
  } catch {
    return [];
  }
}

/** Client-side saved job IDs scoped per signed-in user so bookmarks never leak across accounts. */
export function useSavedJobs() {
  const { user } = useAuth();
  const key = storageKeyFor(user?.id);
  const [ids, setIds] = useState<number[]>(() => readIds(key));

  useEffect(() => {
    setIds(readIds(key));
  }, [key]);

  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === key) setIds(readIds(key));
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [key]);

  const toggle = useCallback(
    (jobId: number) => {
      setIds((prev) => {
        const next = prev.includes(jobId) ? prev.filter((id) => id !== jobId) : [jobId, ...prev];
        try {
          localStorage.setItem(key, JSON.stringify(next));
        } catch {
          // Ignore storage quota errors
        }
        return next;
      });
    },
    [key],
  );

  const isSaved = useCallback((jobId: number) => ids.includes(jobId), [ids]);

  return { savedIds: ids, toggleSave: toggle, isSaved };
}
