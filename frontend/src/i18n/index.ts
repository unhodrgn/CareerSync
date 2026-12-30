import { createContext, createElement, useContext, useEffect, useMemo, useSyncExternalStore, type ReactNode } from 'react';
import en from './en';
import ko from './ko';
import {
  DEFAULT_LOCALE,
  LOCALE_META,
  LOCALE_STORAGE_KEY,
  SUPPORTED_LOCALES,
  detectLocale,
  localeTag,
  parseLocale,
  type Locale,
  type LocaleMeta,
} from '@/components/common/locale';

export {
  DEFAULT_LOCALE,
  LOCALE_META,
  LOCALE_STORAGE_KEY,
  SUPPORTED_LOCALES,
  detectLocale,
  localeTag,
  parseLocale,
  type Locale,
  type LocaleMeta,
};

export type MessageKey = keyof typeof ko;
/** Shape of a locale file: `export default { ... } satisfies Messages`. */
export type Messages = Record<MessageKey, string>;

// Every other file in this folder is a locale named after the file (vi.ts → 'vi'): adding a language is adding a file
const modules = import.meta.glob<Messages>(['./*.ts', '!./index.ts'], {
  eager: true,
  import: 'default',
});
const locales: Record<string, Partial<Messages>> = Object.fromEntries(
  Object.entries(modules).map(([path, messages]) => [path.slice('./'.length, -'.ts'.length), messages]),
);

function readInitialLocale(): Locale {
  if (typeof window === 'undefined') return DEFAULT_LOCALE;
  let stored: string | null;
  try {
    stored = window.localStorage.getItem(LOCALE_STORAGE_KEY);
  } catch {
    stored = null;
  }
  const browserLanguages =
    typeof navigator !== 'undefined'
      ? navigator.languages && navigator.languages.length > 0
        ? navigator.languages
        : navigator.language
          ? [navigator.language]
          : []
      : [];
  return detectLocale(stored, browserLanguages);
}

let currentLocale: Locale = readInitialLocale();
const listeners = new Set<() => void>();

function notifyListeners(): void {
  for (const listener of listeners) listener();
}

/** Active UI locale (`'en' | 'ko' | 'vi'`). */
export function getLocale(): Locale {
  return currentLocale;
}

/** Active BCP-47 locale tag (`'en-US' | 'ko-KR' | 'vi-VN'`) for date and number formatting. */
export function getLocaleTag(): string {
  return localeTag(currentLocale);
}

/** Subscribe to active locale changes; returns an unsubscribe callback. */
export function subscribeLocale(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Switches the UI locale, persists the choice to `localStorage`, updates `<html lang>`, and re-renders subscribers. */
export function setLocale(next: Locale): void {
  if (next === currentLocale) return;
  currentLocale = next;
  if (typeof document !== 'undefined') {
    document.documentElement.lang = next;
  }
  try {
    window.localStorage.setItem(LOCALE_STORAGE_KEY, next);
  } catch {
    // Ignore storage quota or private-browsing failures.
  }
  notifyListeners();
}

export interface LocaleContextValue {
  locale: Locale;
  setLocale: (next: Locale) => void;
}

const LocaleContext = createContext<LocaleContextValue | null>(null);

export function LocaleProvider({ children }: { children: ReactNode }) {
  const locale = useSyncExternalStore(subscribeLocale, getLocale, () => DEFAULT_LOCALE);

  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key !== LOCALE_STORAGE_KEY) return;
      const parsed = parseLocale(event.newValue);
      if (parsed && parsed !== currentLocale) {
        currentLocale = parsed;
        document.documentElement.lang = parsed;
        notifyListeners();
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const value = useMemo<LocaleContextValue>(() => ({ locale, setLocale }), [locale]);
  return createElement(LocaleContext.Provider, { value }, children);
}

/** Subscribes a React component to locale changes and exposes `{ locale, setLocale }`. */
export function useLocale(): LocaleContextValue {
  const ctx = useContext(LocaleContext);
  const syncedLocale = useSyncExternalStore(subscribeLocale, getLocale, () => DEFAULT_LOCALE);
  return ctx ?? { locale: syncedLocale, setLocale };
}

/** UI text for `key` in the current locale; falls back to English. `{name}` placeholders are filled from `vars`. */
export function t(key: MessageKey, vars?: Record<string, string | number>): string {
  let text: string = locales[currentLocale]?.[key] ?? en[key];
  if (vars) for (const [name, value] of Object.entries(vars)) text = text.replaceAll(`{${name}}`, String(value));
  return text;
}

/** Keys that also have a `<key>One` text, for a count of exactly 1. */
type CountKey = { [K in MessageKey]: `${K}One` extends MessageKey ? K : never }[MessageKey];

/** `t` for a text with a count `{n}`: "1 applicant", "2 applicants". */
export function tCount(key: CountKey, n: number): string {
  return n === 1 ? t(`${key}One` as MessageKey) : t(key, { n });
}
