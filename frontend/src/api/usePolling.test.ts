import { renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { usePolling } from './usePolling';

let visibility: DocumentVisibilityState = 'visible';

beforeEach(() => {
  vi.useFakeTimers();
  visibility = 'visible';
  vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visibility);
});
afterEach(() => vi.useRealTimers());

describe('usePolling', () => {
  test('refreshes every interval while active and visible, and gives up after the maximum', () => {
    const refresh = vi.fn();
    renderHook(() => usePolling(true, refresh, 5000, 20_000));
    vi.advanceTimersByTime(15_000);
    expect(refresh).toHaveBeenCalledTimes(3);
    visibility = 'hidden';
    vi.advanceTimersByTime(5000);
    expect(refresh).toHaveBeenCalledTimes(3); // a hidden tab does not poll
    visibility = 'visible';
    vi.advanceTimersByTime(60_000);
    expect(refresh).toHaveBeenCalledTimes(3); // past 20 s: stopped for good
  });

  test('does nothing while inactive and stops when it becomes inactive or unmounts', () => {
    const refresh = vi.fn();
    const { rerender, unmount } = renderHook(({ active }) => usePolling(active, refresh, 1000), { initialProps: { active: false } });
    vi.advanceTimersByTime(5000);
    expect(refresh).not.toHaveBeenCalled();
    rerender({ active: true });
    vi.advanceTimersByTime(2000);
    expect(refresh).toHaveBeenCalledTimes(2);
    rerender({ active: false });
    vi.advanceTimersByTime(5000);
    expect(refresh).toHaveBeenCalledTimes(2);
    rerender({ active: true });
    unmount();
    vi.advanceTimersByTime(5000);
    expect(refresh).toHaveBeenCalledTimes(2);
  });
});
