import { resolveTtownUiV2 } from './uiPolish';
import { readFileSync } from 'node:fs';

describe('resolveTtownUiV2', () => {
  test('enables UI V2 only for the exact true string', () => {
    expect(resolveTtownUiV2('true')).toBe(true);
  });

  test.each([undefined, null, '', 'false', 'TRUE', 'True', '1', ' true', 'true ', true, false, 1])(
    'keeps UI V2 disabled for %p',
    (value) => {
      expect(resolveTtownUiV2(value)).toBe(false);
    },
  );

  test('applies the resolved flag once at the document root for shared CSS gating', () => {
    const appSource = readFileSync(new URL('./App.tsx', import.meta.url), 'utf8');
    const cssSource = readFileSync(new URL('./index.css', import.meta.url), 'utf8');

    expect(appSource).toContain('document.documentElement.dataset.ttownUiV2 = uiV2Enabled');
    expect(cssSource).toContain("[data-ttown-ui-v2='true'] .webgame-hud");
    expect(cssSource).toContain("[data-ttown-ui-v2='true'] .webgame-dock-grid");
    expect(cssSource).toContain('background: rgba(255, 245, 214, 0.94)');
    expect(cssSource).toContain(
      "[data-ttown-ui-v2='true'] .entry-shell-v11 .entry-auth-card > p",
    );
    expect(cssSource).not.toContain("[data-ttown-ui-v2='false'] .webgame-hud");
  });
});
