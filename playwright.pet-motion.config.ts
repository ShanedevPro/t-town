import { defineConfig } from '@playwright/test';
import base from './playwright.config';
export default defineConfig({
  ...base,
  testMatch: /pet-motion\.spec\.ts/,
  outputDir: process.env.PLAYWRIGHT_OUTPUT_DIR ?? '.runtime/pet-motion-review/browser',
  use: {
    ...base.use,
    baseURL: process.env.PLAYWRIGHT_BASE_URL ?? 'http://127.0.0.1:5230',
    video: { mode: 'on', size: { width: 1200, height: 1000 } },
  },
  projects: base.projects?.map((project) => ({
    ...project,
    testMatch: /pet-motion\.spec\.ts/,
    testIgnore: undefined,
  })),
});
