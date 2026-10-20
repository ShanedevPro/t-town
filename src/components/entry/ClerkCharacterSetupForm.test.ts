import { jest } from '@jest/globals';
import { createElement, type ComponentProps } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

type Props = ComponentProps<typeof import('./CharacterSetupForm').CharacterSetupForm>;
let props: Props;
const signOut = jest.fn<() => Promise<void>>();
jest.unstable_mockModule('@clerk/clerk-react', () => ({ useClerk: () => ({ signOut }) }));
jest.unstable_mockModule('./CharacterSetupForm', () => ({
  CharacterSetupForm: (value: Props) => { props = value; return createElement('section', null, value.schoolName); },
}));
const { ClerkCharacterSetupForm } = await import('./ClerkCharacterSetupForm');
beforeEach(() => signOut.mockReset());
function render(onSignedOut: () => void) {
  const onSave = jest.fn<NonNullable<Props['onSave']>>(), onUpload = jest.fn<NonNullable<Props['onUpload']>>();
  renderToStaticMarkup(createElement(ClerkCharacterSetupForm, { schoolName: 'School', email: 'verified@test.example', onSave, onUpload, onSignedOut }));
  expect(props.onSave).toBe(onSave);
  expect(props.onUpload).toBe(onUpload);
  return props.onSwitchAccount!;
}
test('initial profile switching actually signs out before resetting local entry', async () => {
  let finish!: () => void;
  signOut.mockImplementation(() => new Promise<void>((resolve) => { finish = resolve; }));
  const reset = jest.fn(), switchAccount = render(reset), pending = switchAccount();
  expect(signOut).toHaveBeenCalledTimes(1);
  expect(reset).not.toHaveBeenCalled();
  finish(); await pending;
  expect(reset).toHaveBeenCalledTimes(1);
});
test('a sign-out failure leaves the current profile/account active', async () => {
  signOut.mockRejectedValue(new Error('Offline'));
  const reset = jest.fn();
  await expect(render(reset)()).rejects.toThrow('Offline');
  expect(reset).not.toHaveBeenCalled();
});
