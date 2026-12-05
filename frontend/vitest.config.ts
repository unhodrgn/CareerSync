// Vitest (item 3.3): component and hook tests in jsdom, next to the code as src/**/*.test.{ts,tsx}. The Node tests in tests/ keep
// running with node --test (backend/tests/test_frontend_node_unit.py), and the browser flows in e2e/ with Playwright.
import { fileURLToPath, URL } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  test: {
    environment: 'jsdom',
    include: ['src/**/*.test.{ts,tsx}'],
    restoreMocks: true,
    unstubGlobals: true,
  },
});
