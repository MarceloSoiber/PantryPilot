import { defineConfig, devices } from '@playwright/test';
import { resolve } from 'node:path';

const repositoryRoot = resolve(__dirname, '../..');

export default defineConfig({
  testDir: './e2e',
  timeout: 45_000,
  expect: { timeout: 20_000 },
  use: {
    baseURL: 'http://127.0.0.1:4311',
    ...devices['Desktop Chrome'],
    ...(process.env['PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH']
      ? { launchOptions: { executablePath: process.env['PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH'] } }
      : {}),
  },
  webServer: [
    {
      command: 'npm run dev --workspace=@pantry-pilot/api',
      cwd: repositoryRoot,
      env: { DEMO_MODE: 'true', HOST: '127.0.0.1', PORT: '3311' },
      url: 'http://127.0.0.1:3311/api/health',
      reuseExistingServer: false,
      timeout: 60_000,
    },
    {
      command: 'npm run ng --workspace=@pantry-pilot/web -- serve --host 127.0.0.1 --port 4311 --proxy-config proxy.e2e.json',
      cwd: repositoryRoot,
      url: 'http://127.0.0.1:4311/',
      reuseExistingServer: false,
      timeout: 120_000,
    },
  ],
});
