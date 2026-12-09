import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { api, ApiError, SESSION_EXPIRED_EVENT } from './client';

type Reply = { status: number; body?: unknown };
const json = ({ status, body }: Reply) =>
  new Response(status === 204 ? null : JSON.stringify(body ?? {}), { status, headers: { 'Content-Type': 'application/json' } });

/** `fetch` answering each path from its own queue of replies; records the calls. */
function server(replies: Record<string, Reply[]>) {
  const calls: string[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      const path = `${init?.method ?? 'GET'} ${url}`;
      calls.push(path);
      const queue = replies[path];
      if (!queue?.length) throw new Error(`unexpected ${path}`);
      return json(queue.length > 1 ? queue.shift()! : queue[0]);
    }),
  );
  return calls;
}

const signIn = () => (document.cookie = 'cs_session=1; path=/');
const expired = vi.fn();

beforeEach(() => window.addEventListener(SESSION_EXPIRED_EVENT, expired));
afterEach(() => {
  document.cookie = 'cs_session=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/';
  window.removeEventListener(SESSION_EXPIRED_EVENT, expired);
  expired.mockReset();
});

describe('session refresh (D109)', () => {
  test('a 401 on a signed-in call renews the session once and repeats the call', async () => {
    signIn();
    const calls = server({
      'GET /api/users/me': [{ status: 401 }, { status: 200, body: { id: 7 } }],
      'POST /api/auth/refresh': [{ status: 200 }],
    });
    await expect(api.me()).resolves.toEqual({ id: 7 });
    expect(calls).toEqual(['GET /api/users/me', 'POST /api/auth/refresh', 'GET /api/users/me']);
    expect(expired).not.toHaveBeenCalled();
  });

  test('requests waiting at the same time share one refresh', async () => {
    signIn();
    const calls = server({
      'GET /api/users/me': [{ status: 401 }, { status: 200, body: { id: 7 } }],
      'GET /api/cv/me': [{ status: 401 }, { status: 200, body: { id: 1 } }],
      'POST /api/auth/refresh': [{ status: 200 }],
    });
    await Promise.all([api.me(), api.myCv()]);
    expect(calls.filter((c) => c === 'POST /api/auth/refresh')).toHaveLength(1);
  });

  test("another tab's refresh (409) is worth a retry too", async () => {
    signIn();
    server({
      'GET /api/users/me': [{ status: 401 }, { status: 200, body: { id: 7 } }],
      'POST /api/auth/refresh': [{ status: 409, body: { code: 'REFRESH_IN_PROGRESS', message: '' } }],
    });
    await expect(api.me()).resolves.toEqual({ id: 7 });
  });

  test('a session that cannot be renewed ends: the error comes back and the app is told', async () => {
    signIn();
    const calls = server({
      'GET /api/users/me': [{ status: 401, body: { detail: 'Authentication required.' } }],
      'POST /api/auth/refresh': [{ status: 401, body: { code: 'SESSION_EXPIRED', message: '' } }],
    });
    await expect(api.me()).rejects.toMatchObject({ status: 401 });
    expect(calls).toEqual(['GET /api/users/me', 'POST /api/auth/refresh']);
    expect(expired).toHaveBeenCalledTimes(1);
  });

  test('a guest and the login route never try to refresh', async () => {
    const calls = server({
      'GET /api/users/me': [{ status: 401 }],
      'POST /api/auth/login': [{ status: 401, body: { code: 'INVALID_CREDENTIALS', message: '' } }],
    });
    await expect(api.me()).rejects.toBeInstanceOf(ApiError);
    signIn();
    await expect(api.login({ email: 'a@b.test', password: 'x' })).rejects.toMatchObject({ code: 'INVALID_CREDENTIALS' });
    expect(calls).toEqual(['GET /api/users/me', 'POST /api/auth/login']);
    expect(expired).not.toHaveBeenCalled();
  });

  test('sends no Authorization header: the cookies carry the session', async () => {
    server({ 'GET /api/users/me': [{ status: 200, body: {} }] });
    await api.me();
    const init = vi.mocked(fetch).mock.calls[0][1] as RequestInit;
    expect(Object.keys(init.headers as Record<string, string>)).not.toContain('Authorization');
  });
});
