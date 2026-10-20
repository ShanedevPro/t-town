import type { ComponentProps } from 'react';
import { useClerk } from '@clerk/clerk-react';
import { BetaWaitingScreen } from './BetaWaitingScreen';
import { signOutEntryAccount } from './accountEntryFlow';

// Only mount this adapter when Clerk is configured. Local previews need no provider.
export function ClerkBetaWaitingScreen({
  onSignedOut,
  ...props
}: Omit<ComponentProps<typeof BetaWaitingScreen>, 'onSwitchAccount'> & {
  onSignedOut: () => void;
}) {
  const { signOut } = useClerk();
  return (
    <BetaWaitingScreen
      {...props}
      onSwitchAccount={() => signOutEntryAccount(onSignedOut, () => signOut())}
    />
  );
}
