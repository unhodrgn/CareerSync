// Mirrors backend/app/schemas/auth.py.
import type { Locale } from '@/components/common/locale';
import type { Role } from './common';

export interface RegisterIn {
  email: string;
  password: string;
  role: Role;
  display_name: string;
  /** Required when role is company; ignored for seekers. */
  company_name: string | null;
  consent_privacy: boolean;
  consent_ai: boolean;
}

export interface LoginIn {
  email: string;
  password: string;
}

/** Sign up with Google (D107): the email comes from the Google ID token, and there is no password. */
export interface GoogleRegisterIn {
  credential: string;
  role: Role;
  display_name: string;
  company_name: string | null;
  consent_privacy: boolean;
  consent_ai: boolean;
}

export interface AuthProvidersOut {
  /** Set when Sign in with Google is on. */
  google_client_id: string | null;
}

export interface TokenOut {
  access_token: string;
  token_type: 'bearer';
  /** Seconds until the token expires. */
  expires_in: number;
}

export interface UserOut {
  id: number;
  email: string;
  role: Role;
  display_name: string;
  avatar_data_url?: string | null;
  company_id: number | null;
  /** The language the user last chose in the UI; AI text for a seeker follows it (D119). */
  locale: Locale;
  consent_version: string | null;
  created_at: string;
  /** The consent text version the server asks for now. */
  current_consent_version: string;
  /** True when the user must (re-)consent: AI consent withdrawn or given to an older version. */
  consent_required: boolean;
  /** An account made with Google that has no password (D107). */
  google_only: boolean;
}

export interface AccountUpdateIn {
  display_name?: string;
  avatar_data_url?: string | null;
  locale?: Locale;
}

export interface PasswordChangeIn {
  current_password: string;
  new_password: string;
}

export interface ConsentIn {
  /** Must equal `current_consent_version`. */
  version: string;
  consent_privacy: boolean;
  consent_ai: boolean;
}
