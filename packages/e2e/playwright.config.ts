import { defineConfig, devices } from '@playwright/test';

const API = 'http://127.0.0.1:3190';
const WEB = 'http://127.0.0.1:5190';

export default defineConfig({
  testDir: './tests',
  // One API server holds the scenario, so tests take turns
  workers: 1,
  fullyParallel: false,
  forbidOnly: !!process.env['CI'],
  retries: process.env['CI'] ? 1 : 0,
  timeout: 30_000,
  expect: { timeout: 7_000 },
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: WEB,
    timezoneId: 'America/Chicago',
    locale: 'en-US',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'desktop',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } },
      grepInvert: /@phone-only/,
    },
    { name: 'phone', use: { ...devices['Pixel 7'] }, grep: /@phone/ },
  ],
  webServer: [
    {
      command: 'node src/server.ts',
      url: `${API}/health`,
      env: { PORT: '3190' },
      reuseExistingServer: !process.env['CI'],
      stdout: 'ignore',
    },
    {
      command: 'pnpm --filter @chicagorail/frontend exec vite --port 5190 --strictPort --host 127.0.0.1',
      url: WEB,
      env: { VITE_API_ORIGIN: API },
      reuseExistingServer: !process.env['CI'],
      stdout: 'ignore',
    },
  ],
});

export { API, WEB };
