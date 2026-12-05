// Playwright (item 3.3): the main flows in a real browser against the Compose stack in rules mode (no model call, no key).
// Start it first, e.g. `AI_MODE=rules EMBEDDING_MODEL=hashing-ngram-v1 docker compose up -d --build`, then `npm run e2e`.
// E2E_BASE_URL points at another frontend port. The installed Google Chrome is used, so no browser is downloaded.
import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'e2e',
  timeout: 180_000,
  expect: { timeout: 30_000 },
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: process.env.E2E_BASE_URL ?? 'http://localhost:3000',
    channel: 'chrome',
    locale: 'en-US',
    trace: 'retain-on-failure',
    launchOptions: { args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] },
  },
});
