import { readFileSync } from 'node:fs';

describe('product shell copy', () => {
  const appSource = readFileSync(new URL('./App.tsx', import.meta.url), 'utf8');
  const entryFlowSource = readFileSync(
    new URL('./components/entry/EntryFlow.tsx', import.meta.url),
    'utf8',
  );
  const resourcesSource = readFileSync(new URL('./i18n/resources.ts', import.meta.url), 'utf8');

  test('uses T-Town product branding instead of the AI Town demo shell', () => {
    expect(entryFlowSource).toContain('T-Town');
    expect(appSource).not.toContain('AI Town');
    expect(appSource).not.toContain('PoweredByConvex');
    expect(appSource).not.toMatch(/>\s*Star\s*</);
    expect(appSource).not.toContain('github.com/a16z-infra/ai-town');
    expect(appSource).not.toContain('a16z');
  });

  test('describes campus governance play instead of login-based demo use', () => {
    expect(resourcesSource).toContain('campus issues');
    expect(resourcesSource).toContain('Create profile');
    expect(resourcesSource).toContain('Enter Campus');
    expect(resourcesSource).toContain('council');
    expect(appSource).not.toMatch(/\blog in\b/i);
    expect(appSource).not.toMatch(/\blogged in\b/i);
  });
});
