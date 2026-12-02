// Pure locale metadata and browser-language detection, kept free of React and Vite so Node's built-in test runner
// (frontend/tests/i18n.test.ts) can import and unit-test it directly.

export const SUPPORTED_LOCALES = ['en', 'ko', 'vi'] as const;
export type Locale = (typeof SUPPORTED_LOCALES)[number];

export const DEFAULT_LOCALE: Locale = 'en';
export const LOCALE_STORAGE_KEY = 'careersync.locale';

export interface LocaleMeta {
  code: Locale;
  shortLabel: string;
  nativeLabel: string;
  tag: string;
}

export const LOCALE_META: Record<Locale, LocaleMeta> = {
  en: { code: 'en', shortLabel: 'EN', nativeLabel: 'English', tag: 'en-US' },
  ko: { code: 'ko', shortLabel: 'KO', nativeLabel: '한국어', tag: 'ko-KR' },
  vi: { code: 'vi', shortLabel: 'VI', nativeLabel: 'Tiếng Việt', tag: 'vi-VN' },
};

/** Normalizes a locale or BCP-47 language tag (e.g. `vi-VN`, `ko_KR`, `en`) to a supported Locale, or null. */
export function parseLocale(raw: string | null | undefined): Locale | null {
  if (!raw) return null;
  const primary = raw.trim().toLowerCase().split(/[-_]/)[0];
  if (primary === 'en' || primary === 'ko' || primary === 'vi') return primary;
  return null;
}

/**
 * Resolves the initial UI locale: explicit stored preference wins; otherwise the first supported browser language
 * (`vi*` → `'vi'`, `ko*` → `'ko'`, `en*` → `'en'`); falls back to `DEFAULT_LOCALE` (`'en'`).
 */
export function detectLocale(
  stored: string | null | undefined,
  browserLanguages?: readonly string[] | null,
): Locale {
  const fromStorage = parseLocale(stored);
  if (fromStorage) return fromStorage;
  if (browserLanguages) {
    for (const candidate of browserLanguages) {
      const matched = parseLocale(candidate);
      if (matched) return matched;
    }
  }
  return DEFAULT_LOCALE;
}

/** BCP-47 formatting tag for `Intl` and `Date#toLocaleDateString`. */
export function localeTag(locale: Locale): string {
  return LOCALE_META[locale].tag;
}
