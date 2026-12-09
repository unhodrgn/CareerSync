// The main flow (item 3.3): a new seeker signs up, uploads and confirms a CV, applies; the company sees the scored applicant; the
// seeker starts a practice interview. Each run signs up a new seeker, so it can run again on the same database.
import { expect, test, type Page } from '@playwright/test';
import { fileURLToPath } from 'node:url';
import { t } from './text';

const CV = fileURLToPath(new URL('../../data/demo/demo_cv.pdf', import.meta.url));
const JOB = 'Backend Developer (Java/Spring)';
const PASSWORD = 'e2ePass1234';
const email = `e2e-${Date.now()}@seeker.test`;

async function logIn(page: Page, address: string, password: string) {
  await page.goto('/login');
  await page.getByLabel(t('auth.field.email')).fill(address);
  await page.getByLabel(t('auth.field.password'), { exact: true }).fill(password);
  await page.getByRole('button', { name: t('auth.login.submit') }).click();
  await expect(page).not.toHaveURL(/\/login/);
}

test.describe.configure({ mode: 'serial' });

test('a seeker signs up, uploads and confirms a CV, and applies', async ({ page }) => {
  await page.goto('/register');
  await page.getByLabel(t('auth.field.seekerName')).fill('E2E Seeker');
  await page.getByLabel(t('auth.field.email')).fill(email);
  await page.getByLabel(t('auth.field.password'), { exact: true }).fill(PASSWORD);
  await page.getByLabel(t('auth.field.passwordConfirm')).fill(PASSWORD);
  await page.getByLabel(t('auth.consent.all')).check();
  await page.getByRole('button', { name: t('auth.register.submitSeeker') }).click();
  await expect(page).toHaveURL(/\/seeker/);

  await page.goto('/seeker/cv');
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: t('cv.upload.pick') }).click();
  await (await chooser).setFiles(CV);
  await page
    .getByRole('button', { name: t('cv.confirm') })
    .first()
    .click();
  await expect(page.getByText(t('m6.cv.confirmedVer', { v: '' }), { exact: false }).first()).toBeVisible();

  await page.goto('/jobs');
  await page
    .getByRole('link', { name: t('jobs.detailsFor', { title: JOB }) })
    .first()
    .click();
  await page.getByRole('button', { name: t('job.apply'), exact: true }).click();
  await page.getByRole('button', { name: t('job.applyConfirm') }).click();
  await expect(page.getByText(t('job.applied')).first()).toBeVisible();
});

test('the company sees the new applicant with a score', async ({ page }) => {
  await logIn(page, 'hr@nextcode.test', 'demo1234');
  await expect(page).toHaveURL(/\/company/);
  await page.goto('/company/jobs');
  await page
    .locator('article')
    .filter({ hasText: JOB })
    .first()
    .getByRole('link', { name: t('m6.cJobs.applicantsBtn') })
    .click();
  // The worker scores the application in rules mode; the ranking polls until the score is in
  const row = page.getByRole('row').filter({ hasText: email });
  await expect(row).toBeVisible();
  const score = new RegExp(`^${t('apl.detail.score', { n: 'N' }).replace('N', String.raw`\d+`)}$`);
  await expect(row.getByRole('cell', { name: score })).toBeVisible({ timeout: 120_000 });
});

test('the seeker starts a practice interview for that job', async ({ page }) => {
  await logIn(page, email, PASSWORD);
  await page.goto('/seeker/interviews');
  await page.getByLabel(t('m6.sInt.agreeLabel')).check();
  await page.getByRole('button', { name: t('m6.sInt.startBtn') }).click();
  // Rules-mode Compose has no LiveKit: the session is created, and joining the voice room is refused with a clear message
  await expect(page.getByText(t('error.interviewVoiceUnavailable'))).toBeVisible();
});
