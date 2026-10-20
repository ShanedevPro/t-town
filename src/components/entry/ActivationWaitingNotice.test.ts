import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ActivationWaitingNotice } from './ActivationWaitingNotice';

test('a failed availability check is visible and announced without a code form', () => {
  const html = renderToStaticMarkup(
    createElement(ActivationWaitingNotice, {
      message: 'Your account remains registered.',
      error: 'Could not check availability. Please try again later.',
    }),
  );
  expect(html).toContain('role="alert">Could not check availability. Please try again later.');
  expect(html).toContain('role="status">Your account remains registered.');
  expect(html).not.toContain('<form');
});

test('a successful availability response has no empty error announcement', () => {
  expect(
    renderToStaticMarkup(
      createElement(ActivationWaitingNotice, {
        message: 'Please wait for more places.',
        error: '',
      }),
    ),
  ).not.toContain('role="alert"');
});
