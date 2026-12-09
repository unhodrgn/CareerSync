import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { ApiError, api } from '@/api/client';
import { t } from '@/i18n';
import { useInterviewRoom } from './useInterviewRoom';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('useInterviewRoom', () => {
  test('a start that fails shows the error and the ready status, not "creating"', async () => {
    vi.spyOn(api, 'createInterviewSession').mockRejectedValue(new ApiError(429, 'INTERVIEW_DAILY_LIMIT', 'limit'));
    const { result } = renderHook(() => useInterviewRoom({ reloadHistory: () => undefined, onFinished: () => undefined }));

    await act(() => result.current.start({ jobId: 1, consentVersion: 'v1', depth: 2, language: 'vi' }));

    expect(result.current.roomState).toBe('idle');
    expect(result.current.roomError).toBeTruthy();
    expect(result.current.statusMsg).toBe(t('m6.sInt.statusReady'));
  });
});
