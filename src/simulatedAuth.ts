const RELEASE_QA_TOKEN_IDENTIFIER = /^qa:release:v1:[0-9a-f]{64}$/;

export function isReleaseQaTokenIdentifier(value: string | undefined) {
  return RELEASE_QA_TOKEN_IDENTIFIER.test(value ?? '');
}

export function isSimulatedAuthEnabled() {
  if (
    import.meta.env.VITE_CLERK_PUBLISHABLE_KEY ||
    import.meta.env.VITE_TTOWN_ALLOW_SIMULATED_AUTH !== 'true'
  ) {
    return false;
  }

  if (import.meta.env.DEV) {
    return true;
  }

  return (
    import.meta.env.VITE_TTOWN_QA_ARTIFACT === 'true' &&
    isReleaseQaTokenIdentifier(import.meta.env.VITE_TTOWN_QA_TOKEN_IDENTIFIER)
  );
}
