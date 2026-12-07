import { defineConfig } from '@playwright/test';

// Needs the API on :5200 and the frontend on :3100 (npm run dev / start). Uses the Edge that ships with Windows.
export default defineConfig({
  testDir: './e2e',
  timeout: 90_000,
  workers: 1,
  retries: 0,
  reporter: [['list']],
  use: { baseURL: 'http://localhost:3100', channel: 'msedge', trace: 'retain-on-failure', screenshot: 'only-on-failure' },
});
