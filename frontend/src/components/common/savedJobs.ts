import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { api } from '@/api/client';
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

// Signed-in seekers (D108): one shared copy of the server's list, loaded once per user, for every bookmark on the page
let store: { userId: number; ids: number[] } | null = null;
let loadingFor: number | null = null;
const listeners = new Set<() => void>();
const NONE: number[] = [];

function setStore(userId: number, ids: number[]) {
  store = { userId, ids };
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

async function loadFor(userId: number) {
  if (store?.userId === userId || loadingFor === userId) return;
  loadingFor = userId;
  try {
    // Bookmarks this browser kept before (as this seeker or as a guest) move to the account once; a job that is gone is skipped
    const keys = [storageKeyFor(userId), storageKeyFor(undefined)];
    for (const jobId of new Set(keys.flatMap(readIds))) await api.saveJob(jobId).catch(() => undefined);
    const { job_ids } = await api.savedJobs();
    keys.forEach((key) => localStorage.removeItem(key));
    if (loadingFor === userId) setStore(userId, job_ids);
  } catch {
    // Not loaded: the bookmarks show as unsaved, and the next page that needs them tries again
  } finally {
    if (loadingFor === userId) loadingFor = null;
  }
}

/** Saved job ids: on the server for a signed-in seeker (D108), in this browser for guests and company users. */
export function useSavedJobs() {
  const { user } = useAuth();
  const seekerId = user?.role === 'seeker' ? user.id : undefined;
  const serverIds = useSyncExternalStore(subscribe, () => (seekerId !== undefined && store?.userId === seekerId ? store.ids : NONE));
  useEffect(() => {
    if (seekerId !== undefined) void loadFor(seekerId);
  }, [seekerId]);

  const key = storageKeyFor(user?.id);
  const [localIds, setLocalIds] = useState<number[]>(() => (seekerId === undefined ? readIds(key) : []));

  useEffect(() => {
    if (seekerId === undefined) setLocalIds(readIds(key));
  }, [key, seekerId]);

  useEffect(() => {
    if (seekerId !== undefined) return;
    const onStorage = (e: StorageEvent) => {
      if (e.key === key) setLocalIds(readIds(key));
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [key, seekerId]);

  const toggle = useCallback(
    (jobId: number) => {
      if (seekerId !== undefined) {
        if (store?.userId !== seekerId) return; // not loaded yet
        const wasSaved = store.ids.includes(jobId);
        setStore(seekerId, wasSaved ? store.ids.filter((id) => id !== jobId) : [jobId, ...store.ids]);
        // Shown at once; a failed request undoes only this job
        (wasSaved ? api.unsaveJob(jobId) : api.saveJob(jobId)).catch(() => {
          if (store?.userId !== seekerId) return;
          setStore(seekerId, wasSaved ? [jobId, ...store.ids.filter((id) => id !== jobId)] : store.ids.filter((id) => id !== jobId));
        });
        return;
      }
      setLocalIds((prev) => {
        const next = prev.includes(jobId) ? prev.filter((id) => id !== jobId) : [jobId, ...prev];
        try {
          localStorage.setItem(key, JSON.stringify(next));
        } catch {
          // Ignore storage quota errors
        }
        return next;
      });
    },
    [key, seekerId],
  );

  const ids = seekerId !== undefined ? serverIds : localIds;
  const isSaved = useCallback((jobId: number) => ids.includes(jobId), [ids]);

  return { savedIds: ids, toggleSave: toggle, isSaved };
}
