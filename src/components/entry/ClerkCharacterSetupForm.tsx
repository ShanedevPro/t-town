import type { ComponentProps } from 'react';
import { useClerk } from '@clerk/clerk-react';
import { CharacterSetupForm } from './CharacterSetupForm';
import { signOutEntryAccount } from './accountEntryFlow';

// Keep the unconfigured/local profile form independent of Clerk's provider.
export function ClerkCharacterSetupForm({ onSignedOut, ...props }:
  Omit<ComponentProps<typeof CharacterSetupForm>, 'onSwitchAccount'> & {
    onSignedOut: () => void;
  }) {
  const { signOut } = useClerk();
  return <CharacterSetupForm {...props}
    onSwitchAccount={() => signOutEntryAccount(onSignedOut, () => signOut())} />;
}
