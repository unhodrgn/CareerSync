import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { clearApiCache } from './cache';
import { api } from './client';
import { useApi, useSettled } from './useApi';

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => ((resolve = res), (reject = rej)));
  return { promise, resolve, reject };
}

beforeEach(() => clearApiCache());

describe('useApi', () => {
  test('goes from loading to the data, and to the error on failure', async () => {
    const ok = renderHook(() => useApi(() => Promise.resolve(42), []));
    expect(ok.result.current.state.status).toBe('loading');
    await waitFor(() => expect(ok.result.current.state).toEqual({ status: 'ok', data: 42, error: null }));

    const failed = renderHook(() => useApi(() => Promise.reject(new Error('boom')), []));
    await waitFor(() => expect(failed.result.current.state.status).toBe('error'));
  });

  test('drops the answer of a load whose deps changed meanwhile', async () => {
    const first = deferred<string>();
    const second = deferred<string>();
    const loads = [first.promise, second.promise];
    const { result, rerender } = renderHook(({ id }) => useApi(() => loads[id], [id]), { initialProps: { id: 0 } });
    rerender({ id: 1 });
    await act(async () => second.resolve('second'));
    await act(async () => first.resolve('first')); // late answer of the old deps
    expect(result.current.state).toEqual({ status: 'ok', data: 'second', error: null });
  });

  test('aborts the request of the old deps', async () => {
    const signals: (AbortSignal | null | undefined)[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn((_url: string, init: RequestInit) => {
        signals.push(init.signal);
        return new Promise<Response>(() => undefined); // never answers
      }),
    );
    const { rerender, unmount } = renderHook(({ id }) => useApi(() => api.job(id), [id]), { initialProps: { id: 1 } });
    rerender({ id: 2 });
    expect(signals).toHaveLength(2);
    expect(signals[0]?.aborted).toBe(true);
    expect(signals[1]?.aborted).toBe(false);
    unmount();
    expect(signals[1]?.aborted).toBe(true);
  });

  test('with a cache key shows the last answer at once and refreshes behind it', async () => {
    const first = renderHook(() => useApi(() => Promise.resolve('v1'), [], { cacheKey: 'k' }));
    await waitFor(() => expect(first.result.current.state.data).toBe('v1'));
    first.unmount();

    const later = deferred<string>();
    const second = renderHook(() => useApi(() => later.promise, [], { cacheKey: 'k' }));
    expect(second.result.current.state).toEqual({ status: 'ok', data: 'v1', error: null }); // no loading flash
    await act(async () => later.resolve('v2'));
    expect(second.result.current.state.data).toBe('v2');

    clearApiCache(); // sign-in, sign-out and an expired session empty it
    const third = renderHook(() => useApi(() => new Promise<string>(() => undefined), [], { cacheKey: 'k' }));
    expect(third.result.current.state.status).toBe('loading');
  });

  test('refresh keeps the data on screen and a failed refresh keeps it too', async () => {
    let answer: Promise<number> = Promise.resolve(1);
    const { result } = renderHook(() => useApi(() => answer, []));
    await waitFor(() => expect(result.current.state.data).toBe(1));
    answer = Promise.reject(new Error('offline'));
    await act(async () => result.current.refresh());
    expect(result.current.state).toEqual({ status: 'ok', data: 1, error: null });
    answer = Promise.resolve(2);
    await act(async () => result.current.refresh());
    expect(result.current.state.data).toBe(2);
  });
});

test('useSettled waits for every first answer, and a reload does not reset it', async () => {
  const slow = deferred<number>();
  const loads = [Promise.reject(new Error('boom')), slow.promise, new Promise<number>(() => undefined)];
  let round = 1;
  const { result } = renderHook(() => {
    const failed = useApi(() => loads[0], []);
    const other = useApi(() => loads[round], []);
    return { other, settled: useSettled(failed.state, other.state) };
  });
  await act(async () => undefined);
  expect(result.current.settled).toBe(false); // one failed, one still loading
  await act(async () => slow.resolve(1));
  expect(result.current.settled).toBe(true);
  round = 2;
  await act(async () => result.current.other.reload());
  expect(result.current.other.state.status).toBe('loading');
  expect(result.current.settled).toBe(true);
});
