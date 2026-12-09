import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { clearApiCache } from '@/api/cache';
import { api, SESSION_EXPIRED_EVENT } from '@/api/client';
import { useLocale } from '@/i18n';
import { paths } from '@/routes/paths';
import type { GoogleRegisterIn, UserOut } from '@/types/auth';
import type { Role } from '@/types/common';
import { hasSession } from './session';

type AuthStatus = 'loading' | 'guest' | 'signed-in';

interface AuthValue {
  status: AuthStatus;
  user: UserOut | null;
  /** True after a signed-in request came back 401 and the session could not be renewed: the login page says so. */
  sessionExpired: boolean;
  login: (email: string, password: string) => Promise<UserOut>;
  /** Log in with a Google ID token; throws ApiError `GOOGLE_SIGNUP_REQUIRED` when no account uses it yet (D107). */
  loginWithGoogle: (credential: string) => Promise<UserOut>;
  registerWithGoogle: (body: GoogleRegisterIn) => Promise<UserOut>;
  logout: () => void;
  /** Ends every session of this account, this one included (D109). */
  logoutAll: () => Promise<void>;
  /** Deletes this account after the user typed its email (D122), then signs out. */
  deleteAccount: (confirmEmail: string) => Promise<void>;
  /** Replace the current user, e.g. with the response of POST /api/users/me/consent. */
  setUser: (user: UserOut) => void;
}

const AuthContext = createContext<AuthValue | null>(null);

/** Holds the current user (GET /api/users/me) of the cookie session; exposes login/logout. */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUserState] = useState<UserOut | null>(null);
  const [status, setStatus] = useState<AuthStatus>(() => (hasSession() ? 'loading' : 'guest'));
  const [sessionExpired, setSessionExpired] = useState(false);
  const { locale } = useLocale();

  // The account keeps the language chosen in the UI, so AI text made for the user follows it (D119)
  useEffect(() => {
    if (!user || user.locale === locale) return;
    let cancelled = false;
    api
      .updateMe({ locale })
      .then((next) => {
        if (!cancelled) setUserState(next);
      })
      .catch(() => undefined); // the next change or sign-in tries again
    return () => {
      cancelled = true;
    };
  }, [user, locale]);

  // A session from an earlier visit (any tab of this browser): load its user, or stay a guest if it has ended
  useEffect(() => {
    if (!hasSession()) return;
    let cancelled = false;
    api
      .me()
      .then((me) => {
        if (cancelled) return;
        setUserState(me);
        setStatus('signed-in');
      })
      .catch(() => {
        if (cancelled) return;
        setStatus('guest');
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const onExpired = () => {
      setUserState(null);
      setStatus('guest');
      setSessionExpired(true);
    };
    window.addEventListener(SESSION_EXPIRED_EVENT, onExpired);
    return () => window.removeEventListener(SESSION_EXPIRED_EVENT, onExpired);
  }, []);

  /** After a route that set the session cookies: load the user. */
  const signedIn = useCallback(async () => {
    clearApiCache(); // another account's cached answers must not show
    const me = await api.me();
    setUserState(me);
    setStatus('signed-in');
    setSessionExpired(false);
    return me;
  }, []);

  const login = useCallback(
    async (email: string, password: string) => {
      await api.login({ email, password });
      return signedIn();
    },
    [signedIn],
  );

  const loginWithGoogle = useCallback(
    async (credential: string) => {
      await api.googleLogin(credential);
      return signedIn();
    },
    [signedIn],
  );

  const registerWithGoogle = useCallback(
    async (body: GoogleRegisterIn) => {
      await api.googleRegister(body);
      return signedIn();
    },
    [signedIn],
  );

  const signedOut = useCallback(() => {
    clearApiCache();
    setUserState(null);
    setStatus('guest');
    setSessionExpired(false);
  }, []);

  const logout = useCallback(() => {
    void api.logout().catch(() => undefined); // the cookies end with the response; the screen does not wait for it
    signedOut();
  }, [signedOut]);

  const logoutAll = useCallback(async () => {
    await api.logoutAll();
    signedOut();
  }, [signedOut]);

  const deleteAccount = useCallback(
    async (confirmEmail: string) => {
      await api.deleteAccount(confirmEmail);
      signedOut();
    },
    [signedOut],
  );

  const setUser = useCallback((next: UserOut) => setUserState(next), []);

  const value = useMemo(
    () => ({ status, user, sessionExpired, login, loginWithGoogle, registerWithGoogle, logout, logoutAll, deleteAccount, setUser }),
    [status, user, sessionExpired, login, loginWithGoogle, registerWithGoogle, logout, logoutAll, deleteAccount, setUser],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error('useAuth must be used inside AuthProvider');
  return value;
}

/** Where a signed-in user of this role lands. */
export function homeFor(role: Role): string {
  return role === 'seeker' ? paths.seeker.recommended : paths.company.jobs;
}

/** A `?next=` value is followed only when it is a path on this site (no scheme, no `//host`). */
export function safeNext(next: string | null): string | null {
  return next && next.startsWith('/') && !next.startsWith('//') && !next.startsWith('/\\') ? next : null;
}

/**
 * The consent text changed since the user last agreed (D16, D17): the user must agree again before going on.
 * The user may also have withdrawn AI consent; agreeing again covers both.
 */
export function consentOutdated(user: UserOut): boolean {
  return user.consent_required && user.consent_version !== user.current_consent_version;
}

/**
 * AI consent withdrawn on the current text version (D17). `consent_required` with the current version can only
 * mean `consent_ai_at` is null, since withdrawing keeps `consent_version`. The user keeps using the app; each
 * AI feature answers 409 `AI_CONSENT_REQUIRED` and the shell offers to agree again.
 */
export function aiConsentWithdrawn(user: UserOut): boolean {
  return user.consent_required && user.consent_version === user.current_consent_version;
}

/** `/consent` with a way back to `next`. */
export function consentPath(next: string): string {
  return `${paths.consent}?next=${encodeURIComponent(next)}`;
}

/** Where to send a user right after signing in: consent first when the consent text changed (D17). */
export function afterSignIn(user: UserOut, next: string | null): string {
  const target = safeNext(next) ?? homeFor(user.role);
  return consentOutdated(user) ? consentPath(target) : target;
}
