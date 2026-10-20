import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import { TypewriterText, shouldAnimateTypewriter } from './TypewriterText';

describe('instant private dialogue', () => {
  test.each([true, false])(
    'preserves combined emoji and exposes the reply once, reduced motion %s',
    (reduced) => {
      const text = '收到👩🏽‍💻！一起加油🫶';
      expect(shouldAnimateTypewriter({ active: true, prefersReducedMotion: reduced, text })).toBe(
        false,
      );
      expect(renderToStaticMarkup(createElement(TypewriterText, { text, active: true }))).toBe(
        `<span>${text}</span>`,
      );
    },
  );
});
