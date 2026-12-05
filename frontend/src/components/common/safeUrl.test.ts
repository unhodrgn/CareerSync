import { describe, expect, test } from 'vitest';
import { safeUrl } from './safeUrl';

describe('safeUrl', () => {
  test('keeps http and https links', () => {
    expect(safeUrl('https://developer.mozilla.org/docs')).toBe('https://developer.mozilla.org/docs');
    expect(safeUrl('http://example.test/a?b=1')).toBe('http://example.test/a?b=1');
  });

  test.each([
    'javascript:alert(1)',
    ' JavaScript:alert(1)',
    'data:text/html,<script>alert(1)</script>',
    'vbscript:x',
    'file:///etc/passwd',
    '/relative',
    'not a url',
    '',
  ])('drops %j', (url) => {
    expect(safeUrl(url)).toBeUndefined();
  });
});
