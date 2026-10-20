import { createElement } from 'react';

// Private chat is already complete when it arrives. Reveal it immediately: this
// preserves every grapheme, avoids artificial latency, and reads once with AT.
export function shouldAnimateTypewriter(_options: {
  active: boolean;
  prefersReducedMotion: boolean;
  text: string;
}) {
  return false;
}
export function TypewriterText({ text }: { text: string; active: boolean; intervalMs?: number }) {
  return createElement('span', null, text);
}
