// Unit tests for frontend i18n locale detection and translation completeness (en / ko / vi).
// Run: node --test frontend/tests/   (also executed by backend/tests/test_frontend_node_unit.py in pytest).
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import en from '../src/i18n/en.ts';
import ko from '../src/i18n/ko.ts';
import {
  DEFAULT_LOCALE,
  LOCALE_META,
  SUPPORTED_LOCALES,
  detectLocale,
  localeTag,
  parseLocale,
} from '../src/components/common/locale.ts';
import vi from '../src/i18n/vi.ts';

const PLACEHOLDER = /\{(\w+)\}/g;

function placeholdersOf(text: string): string[] {
  return [...text.matchAll(PLACEHOLDER)].map((m) => m[1]).sort();
}

describe('locale detection and parsing', () => {
  test('parseLocale recognizes primary subtags case-insensitively', () => {
    assert.equal(parseLocale('en'), 'en');
    assert.equal(parseLocale('en-US'), 'en');
    assert.equal(parseLocale('ko-KR'), 'ko');
    assert.equal(parseLocale('KO_kr'), 'ko');
    assert.equal(parseLocale('vi-VN'), 'vi');
    assert.equal(parseLocale('  vi  '), 'vi');
    assert.equal(parseLocale('ja-JP'), null);
    assert.equal(parseLocale(''), null);
    assert.equal(parseLocale(null), null);
    assert.equal(parseLocale(undefined), null);
  });

  test('detectLocale prefers stored preference over browser languages', () => {
    assert.equal(detectLocale('ko', ['vi-VN', 'en-US']), 'ko');
    assert.equal(detectLocale('vi', ['en-US']), 'vi');
    assert.equal(detectLocale('en', ['ko-KR']), 'en');
  });

  test('detectLocale falls back to first supported browser language when nothing is stored', () => {
    assert.equal(detectLocale(null, ['vi-VN', 'en-US']), 'vi');
    assert.equal(detectLocale(undefined, ['fr-FR', 'ko-KR', 'en-US']), 'ko');
    assert.equal(detectLocale('invalid', ['vi']), 'vi');
    assert.equal(detectLocale(null, ['ja-JP', 'de-DE']), DEFAULT_LOCALE);
    assert.equal(detectLocale(null, []), DEFAULT_LOCALE);
  });

  test('localeTag returns valid BCP-47 tags for every supported locale', () => {
    for (const code of SUPPORTED_LOCALES) {
      assert.ok(LOCALE_META[code].nativeLabel.length > 0);
      assert.match(localeTag(code), /^[a-z]{2}-[A-Z]{2}$/);
    }
    assert.equal(localeTag('en'), 'en-US');
    assert.equal(localeTag('ko'), 'ko-KR');
    assert.equal(localeTag('vi'), 'vi-VN');
  });
});

describe('translation catalog parity (en / ko / vi)', () => {
  const koKeys = Object.keys(ko);
  const enKeys = Object.keys(en);
  const viKeys = Object.keys(vi);

  test('en, ko, and vi define the exact same set of keys', () => {
    const koSet = new Set(koKeys);
    const enSet = new Set(enKeys);
    const viSet = new Set(viKeys);

    assert.deepEqual(
      koKeys.filter((k) => !enSet.has(k)),
      [],
      'keys in ko.ts missing from en.ts',
    );
    assert.deepEqual(
      enKeys.filter((k) => !koSet.has(k)),
      [],
      'keys in en.ts missing from ko.ts',
    );
    assert.deepEqual(
      koKeys.filter((k) => !viSet.has(k)),
      [],
      'keys in ko.ts missing from vi.ts',
    );
    assert.deepEqual(
      viKeys.filter((k) => !koSet.has(k)),
      [],
      'keys in vi.ts missing from ko.ts',
    );
  });

  test('no translation value is empty or whitespace-only', () => {
    for (const [name, catalog] of [
      ['en', en],
      ['ko', ko],
      ['vi', vi],
    ] as const) {
      const empties = Object.entries(catalog)
        .filter(([, value]) => typeof value !== 'string' || value.trim().length === 0)
        .map(([key]) => key);
      assert.deepEqual(empties, [], `${name}.ts has empty values`);
    }
  });

  test('every key preserves identical {placeholder} variables across en, ko, and vi', () => {
    const mismatches: string[] = [];
    for (const key of koKeys as (keyof typeof ko)[]) {
      const expected = placeholdersOf(en[key]);
      const koVars = placeholdersOf(ko[key]);
      const viVars = placeholdersOf(vi[key]);
      if (expected.join(',') !== koVars.join(',')) {
        mismatches.push(`ko:${key} expected {${expected.join(',')}} got {${koVars.join(',')}}`);
      }
      if (expected.join(',') !== viVars.join(',')) {
        mismatches.push(`vi:${key} expected {${expected.join(',')}} got {${viVars.join(',')}}`);
      }
    }
    assert.deepEqual(mismatches, []);
  });
});
