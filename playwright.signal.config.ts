import base from './playwright.config';
import { defineConfig } from '@playwright/test';
export default defineConfig({
  ...base,
  testMatch: /signal-discovery\.spec\.ts/,
  use: { ...base.use, baseURL: process.env.PLAYWRIGHT_BASE_URL ?? 'http://127.0.0.1:5230' },
  projects: base.projects!.map((p) => ({
    ...p,
    testMatch: /signal-discovery\.spec\.ts/,
    testIgnore: [],
  })),
});
