import { existsSync } from 'fs';
import { defineConfig } from '@playwright/test';

const systemChromiumCandidates = [
  process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Chromium.app/Contents/MacOS/Chromium',
  '/usr/bin/google-chrome-stable',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
].filter(Boolean) as string[];

const executablePath = systemChromiumCandidates.find((candidate) => existsSync(candidate));

export default defineConfig({
  testDir: './tests/browser',
  // Keep trace HTML outside a running Vite tree during shared-worktree QA.
  outputDir: process.env.PLAYWRIGHT_OUTPUT_DIR ?? './qa-reports/playwright-results',
  // Browser QA shares one simulated student and one Convex world. Running serially
  // avoids cross-test world state and headless WebGL contention.
  workers: 1,
  timeout: 90_000,
  expect: {
    timeout: 15_000,
  },
  use: {
    baseURL: process.env.PLAYWRIGHT_BASE_URL ?? 'http://127.0.0.1:5178',
    headless: true,
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      testIgnore: /webkit-smoke\.spec\.ts/,
      use: {
        browserName: 'chromium',
        launchOptions: {
          ...(executablePath ? { executablePath } : {}),
          args: ['--no-sandbox', '--disable-dev-shm-usage'],
        },
      },
    },
    {
      name: 'webkit',
      testMatch:
        /(?:webkit-smoke|browser-layout|governance-retirement|open-registration|waitlist)\.spec\.ts/,
      use: {
        browserName: 'webkit',
      },
    },
  ],
  reporter: [['list']],
});
