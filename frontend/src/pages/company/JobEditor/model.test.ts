import { describe, expect, test } from 'vitest';
import { toHundred, type Row } from './model';

const rows = (...weights: string[]): Row[] =>
  weights.map((weight, key) => ({ key, name: `c${key}`, description: '', category: 'skill', weight }));
const weights = (r: Row[]) => r.map((x) => Number(x.weight));

describe('toHundred', () => {
  test('keeps the proportions and sums to exactly 100', () => {
    expect(weights(toHundred(rows('50', '30')))).toEqual([62, 38]);
    expect(weights(toHundred(rows('1', '1', '1')))).toEqual([34, 33, 33]); // the leftover point goes to the first row
  });

  test('gives every row at least 1, reading blanks and nonsense as 1', () => {
    const out = weights(toHundred(rows('', 'abc', '0', '1000')));
    expect(out.reduce((a, b) => a + b, 0)).toBe(100);
    expect(Math.min(...out)).toBeGreaterThanOrEqual(1);
    expect(out[3]).toBeGreaterThan(90);
  });

  test('leaves an empty list alone', () => {
    expect(toHundred([])).toEqual([]);
  });
});
