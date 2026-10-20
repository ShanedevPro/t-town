import { resolveTtownPortraitsV1 } from './portraitFeature';
import { readFileSync } from 'node:fs';

describe('resolveTtownPortraitsV1', () => {
  test('enables portraits by default and for the exact true string', () => {
    expect(resolveTtownPortraitsV1(undefined)).toBe(true);
    expect(resolveTtownPortraitsV1('true')).toBe(true);
  });

  test.each([null, '', 'false', 'TRUE', '1', ' true', 'true ', true, 1])(
    'uses the safe legacy fallback for %p',
    (value) => {
      expect(resolveTtownPortraitsV1(value as string | undefined)).toBe(false);
    },
  );

  test('publishes the resolved state on the document root', () => {
    const appSource = readFileSync(new URL('./App.tsx', import.meta.url), 'utf8');

    expect(appSource).toContain('document.documentElement.dataset.ttownPortraitsV1');
    expect(appSource).toContain('delete document.documentElement.dataset.ttownPortraitsV1');
  });
});
