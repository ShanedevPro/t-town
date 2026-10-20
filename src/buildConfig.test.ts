import { readFileSync } from 'node:fs';

describe('TypeScript build config', () => {
  test('excludes generated Vite output from future typechecks', () => {
    const tsconfig = JSON.parse(readFileSync(new URL('../tsconfig.json', import.meta.url), 'utf8'));

    expect(tsconfig.exclude).toContain('node_modules');
    expect(tsconfig.exclude).toContain('dist');
  });

  test('lets Rollup keep dependency order instead of forcing circular vendor chunks', () => {
    const viteConfig = readFileSync(new URL('../vite.config.ts', import.meta.url), 'utf8');

    expect(viteConfig).not.toContain('manualChunks');
    expect(viteConfig).not.toContain("return 'react-vendor'");
    expect(viteConfig).not.toContain("return 'vendor'");
  });
});
