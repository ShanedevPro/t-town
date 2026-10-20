import { defineConfig } from '@playwright/test';
import base from './playwright.config';

export default defineConfig({
  ...base,
  testDir: './tests/browser',
  outputDir: process.env.PLAYWRIGHT_OUTPUT_DIR ?? '/tmp/ttown-night-map-qa',
  use: { ...base.use, baseURL: process.env.PLAYWRIGHT_BASE_URL ?? 'http://127.0.0.1:5187' },
  projects: base.projects!.map((project) => ({
    ...project,
    testMatch:
      project.name === 'webkit'
        ? /night-map\.spec\.ts/
        : /(?:night-map|npc-labels|blackboard-rotation|partner-posters)\.spec\.ts/,
  })),
});
