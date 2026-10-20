import { ReactNode, useMemo } from 'react';
import { ConvexReactClient, ConvexProvider } from 'convex/react';
import { ConvexProviderWithClerk } from 'convex/react-clerk';
import { ClerkProvider, useAuth } from '@clerk/clerk-react';

/**
 * Determines the Convex deployment to use.
 *
 * We perform load balancing on the frontend, by randomly selecting one of the available instances.
 * We use localStorage so that individual users stay on the same instance.
 */
function convexUrl(): string | null {
  const url = import.meta.env.VITE_CONVEX_URL as string;
  if (!url) {
    return null;
  }
  return url;
}

export default function ConvexClientProvider({ children }: { children: ReactNode }) {
  const url = convexUrl();
  const clerkPublishableKey = import.meta.env.VITE_CLERK_PUBLISHABLE_KEY as string | undefined;
  const convex = useMemo(
    () => (url ? new ConvexReactClient(url, { unsavedChangesWarning: false }) : null),
    [url],
  );

  if (!convex) {
    if (clerkPublishableKey) {
      return <ClerkProvider publishableKey={clerkPublishableKey}>{children}</ClerkProvider>;
    }
    return <>{children}</>;
  }

  if (clerkPublishableKey) {
    return (
      <ClerkProvider publishableKey={clerkPublishableKey}>
        <ConvexProviderWithClerk client={convex} useAuth={useAuth}>
          {children}
        </ConvexProviderWithClerk>
      </ClerkProvider>
    );
  }

  return <ConvexProvider client={convex}>{children}</ConvexProvider>;
}
