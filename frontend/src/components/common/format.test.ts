import { beforeAll, expect, test } from 'vitest';
import { setLocale, tCount } from '@/i18n';
import { cameFrom, fromOf } from '@/routes/cameFrom';
import { closingLabel } from './format';

beforeAll(() => setLocale('en'));

test('a job card date says what it is', () => {
  expect(closingLabel({ deadline: '2027-01-17' })).toBe('Closes Jan 17, 2027');
  expect(closingLabel({ deadline: '2026-01-17', expired: true })).toBe('Closed Jan 17, 2026');
  expect(closingLabel({ deadline: null })).toBe('Open until filled');
});

test('a count of one is singular', () => {
  expect(tCount('m6.apl.totalCount', 1)).toBe('1 applicant');
  expect(tCount('m6.apl.totalCount', 0)).toBe('0 applicants');
  expect(tCount('m6.apl.totalCount', 48)).toBe('48 applicants');
});

test('the back link takes only an in-app path', () => {
  expect(fromOf(cameFrom({ pathname: '/seeker/jobs', search: '?tab=saved' }))).toBe('/seeker/jobs?tab=saved');
  expect(fromOf(null)).toBeNull();
  expect(fromOf({ handoff: {} })).toBeNull();
});
