import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, test, vi } from 'vitest';

const auth = vi.hoisted(() => ({ user: null as null | { id: number; role: 'seeker' | 'company' } }));
const server = vi.hoisted(() => ({ ids: [] as number[], fail: false }));

vi.mock('@/auth/AuthContext', () => ({ useAuth: () => ({ user: auth.user }) }));
vi.mock('@/api/client', () => ({
  api: {
    savedJobs: vi.fn(async () => ({ job_ids: [...server.ids] })),
    saveJob: vi.fn(async (id: number) => {
      if (server.fail) throw new Error('offline');
      if (id !== 99999 && !server.ids.includes(id)) server.ids.unshift(id);
    }),
    unsaveJob: vi.fn(async (id: number) => {
      if (server.fail) throw new Error('offline');
      server.ids = server.ids.filter((x) => x !== id);
    }),
  },
}));

const KEY = 'careersync:saved-jobs:v1';

async function hook() {
  vi.resetModules(); // the module keeps one shared copy of the server's list
  const { useSavedJobs } = await import('./savedJobs');
  return renderHook(() => useSavedJobs());
}

beforeEach(() => {
  localStorage.clear();
  auth.user = null;
  server.ids = [];
  server.fail = false;
});

describe('useSavedJobs (D108)', () => {
  test('a guest keeps bookmarks in this browser', async () => {
    const { result } = await hook();
    act(() => result.current.toggleSave(3));
    expect(result.current.isSaved(3)).toBe(true);
    expect(JSON.parse(localStorage.getItem(`${KEY}:guest`)!)).toEqual([3]);
    act(() => result.current.toggleSave(3));
    expect(result.current.savedIds).toEqual([]);
  });

  test("a seeker's browser bookmarks move to the account on sign-in", async () => {
    localStorage.setItem(`${KEY}:guest`, '[1]');
    localStorage.setItem(`${KEY}:5`, '[99999]'); // a job that is gone is skipped
    server.ids = [2];
    auth.user = { id: 5, role: 'seeker' };
    const { result } = await hook();
    await waitFor(() => expect(result.current.savedIds).toEqual([1, 2]));
    expect(localStorage.getItem(`${KEY}:guest`)).toBeNull();
    expect(localStorage.getItem(`${KEY}:5`)).toBeNull();
  });

  test('a seeker sees a toggle at once, and a failed request undoes only that job', async () => {
    server.ids = [2];
    auth.user = { id: 5, role: 'seeker' };
    const { result } = await hook();
    await waitFor(() => expect(result.current.savedIds).toEqual([2]));
    await act(async () => result.current.toggleSave(4));
    expect(result.current.savedIds).toEqual([4, 2]);
    expect(server.ids).toEqual([4, 2]);

    server.fail = true;
    act(() => result.current.toggleSave(2));
    expect(result.current.isSaved(2)).toBe(false); // optimistic
    await waitFor(() => expect(result.current.isSaved(2)).toBe(true)); // undone
    expect(result.current.isSaved(4)).toBe(true);
  });

  test('a company user keeps bookmarks in the browser under its own key', async () => {
    auth.user = { id: 9, role: 'company' };
    const { result } = await hook();
    act(() => result.current.toggleSave(1));
    expect(JSON.parse(localStorage.getItem(`${KEY}:9`)!)).toEqual([1]);
  });
});
