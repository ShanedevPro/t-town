import { jest } from '@jest/globals';
import { createElement, type ComponentProps } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { signOutEntryAccount } from './accountEntryFlow';

type WaitingProps = ComponentProps<typeof import('./BetaWaitingScreen').BetaWaitingScreen>;
let waitingProps: WaitingProps;
const signOut = jest.fn<() => Promise<void>>();
jest.unstable_mockModule('@clerk/clerk-react', () => ({ useClerk: () => ({ signOut }) }));
jest.unstable_mockModule('./BetaWaitingScreen', () => ({
  BetaWaitingScreen: (props: WaitingProps) => {
    waitingProps = props;
    return createElement('section', null, props.email);
  },
}));
const { ClerkBetaWaitingScreen } = await import('./ClerkBetaWaitingScreen');

function renderWaiting(onSignedOut: () => void, onBack = jest.fn()) {
  renderToStaticMarkup(createElement(ClerkBetaWaitingScreen, {
    email: 'fixture@stu.pku.edu.cn',
    schoolName: 'Peking University',
    onRedeem: () => Promise.resolve({ accepted: false }),
    onSignedOut,
    onBack,
  }));
  return onBack;
}

beforeEach(() => signOut.mockReset());

test('Switch account ends Clerk authentication before resetting entry', async () => {
  let signedIn = true;
  let completeSignOut!: () => void;
  signOut.mockImplementation(() => new Promise<void>((resolve) => {
    completeSignOut = () => { signedIn = false; resolve(); };
  }));
  const reset = jest.fn(() => expect(signedIn).toBe(false));
  renderWaiting(reset);
  const switching = waitingProps.onSwitchAccount!();
  expect(signOut).toHaveBeenCalledTimes(1);
  expect(reset).not.toHaveBeenCalled();
  completeSignOut();
  await switching;
  expect(reset).toHaveBeenCalledTimes(1);
});

test('failed sign-out rejects the action without resetting the current account', async () => {
  signOut.mockRejectedValue(new Error('Sign-out unavailable'));
  const reset = jest.fn();
  renderWaiting(reset);
  await expect(waitingProps.onSwitchAccount!()).rejects.toThrow('Sign-out unavailable');
  expect(reset).not.toHaveBeenCalled();
});

test('Go back remains separate from Switch account and does not sign out', () => {
  const reset = jest.fn();
  const back = renderWaiting(reset);
  expect(waitingProps.onBack).toBe(back);
  expect(waitingProps.onSwitchAccount).not.toBe(back);
  waitingProps.onBack!();
  expect(back).toHaveBeenCalledTimes(1);
  expect(signOut).not.toHaveBeenCalled();
  expect(reset).not.toHaveBeenCalled();
});

test('unconfigured local preview resets without requiring Clerk', async () => {
  const reset = jest.fn();
  await signOutEntryAccount(reset);
  expect(reset).toHaveBeenCalledTimes(1);
  expect(signOut).not.toHaveBeenCalled();
});

test('the waiting adapter forwards deletion independently from account switching', () => {
  const onDeleteAccount = jest.fn<() => Promise<void>>(), reset = jest.fn();
  renderToStaticMarkup(createElement(ClerkBetaWaitingScreen, {
    email: 'invited@example.test', schoolName: 'Invited guest',
    onRedeem: async () => ({ accepted: false }), onSignedOut: reset, onDeleteAccount,
  }));
  expect(waitingProps.onDeleteAccount).toBe(onDeleteAccount);
  expect(waitingProps.onSwitchAccount).not.toBe(onDeleteAccount);
});
