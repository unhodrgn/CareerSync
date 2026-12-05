// Sign in with Google (D107): Google's script renders the button and hands back an ID token, which the backend verifies.
import { getLocale } from '@/i18n';

interface GoogleIdApi {
  initialize: (options: { client_id: string; callback: (response: { credential: string }) => void; ux_mode: 'popup' }) => void;
  renderButton: (parent: HTMLElement, options: Record<string, string | number>) => void;
}

declare global {
  interface Window {
    google?: { accounts: { id: GoogleIdApi } };
  }
}

const SCRIPT = 'https://accounts.google.com/gsi/client'; // allowed by the CSP (frontend/security-headers.inc)
let loading: Promise<GoogleIdApi> | null = null;

function loadScript(): Promise<GoogleIdApi> {
  loading ??= new Promise<GoogleIdApi>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = SCRIPT;
    script.async = true;
    script.onload = () => (window.google ? resolve(window.google.accounts.id) : reject(new Error('gsi')));
    script.onerror = () => {
      loading = null; // a later page may try again
      reject(new Error('gsi'));
    };
    document.head.appendChild(script);
  });
  return loading;
}

/** Draws Google's button into `parent`; `onCredential` gets the ID token after the user picks an account. */
export async function renderGoogleButton(parent: HTMLElement, clientId: string, onCredential: (credential: string) => void) {
  const id = await loadScript();
  id.initialize({ client_id: clientId, callback: (response) => onCredential(response.credential), ux_mode: 'popup' });
  parent.replaceChildren();
  id.renderButton(parent, {
    type: 'standard',
    theme: 'outline',
    size: 'large',
    text: 'continue_with',
    shape: 'pill',
    locale: getLocale(),
    width: Math.min(parent.clientWidth || 400, 400),
  });
}

/**
 * A Google sign-in with no account yet, handed from the login page to the sign-up page. Kept in memory only, never in storage
 * or the URL: the ID token is a credential, and it lapses within the hour anyway.
 */
export interface GoogleSignup {
  credential: string;
  email: string;
  name: string;
}

let pending: GoogleSignup | null = null;

export function holdGoogleSignup(signup: GoogleSignup | null): void {
  pending = signup;
}

/** Read without taking it (React may render a page twice); the sign-up page clears it when done. */
export function heldGoogleSignup(): GoogleSignup | null {
  return pending;
}

/** The fields of a `GOOGLE_SIGNUP_REQUIRED` answer, with the credential that got it. */
export function googleSignupFrom(credential: string, body: Record<string, unknown> | null): GoogleSignup {
  return { credential, email: String(body?.email ?? ''), name: String(body?.name ?? '') };
}
