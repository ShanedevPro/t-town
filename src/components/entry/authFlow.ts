export type ClerkEmailFactorLike = {
  strategy: string;
  emailAddressId?: string;
};

export type AuthFlowResult =
  | { kind: 'awaiting_email_code' }
  | { kind: 'awaiting_second_factor_email_code' }
  | { kind: 'complete'; sessionId: string }
  | { kind: 'requires_password_reset' };

export type ObscuredIdentifierTransition = { phase: 'reset_code'; status: 'reset_code_sent' };

const CLERK_ERROR_KEYS: Record<string, string> = {
  captcha_failed: 'authCaptchaError',
  captcha_invalid: 'authCaptchaError',
  form_code_expired: 'authCodeExpired',
  form_code_incorrect: 'authCodeIncorrect',
  form_identifier_exists: 'authAlreadyRegistered',
  form_param_format_invalid: 'authFormatInvalid',
  form_password_length_too_short: 'authPasswordTooShort',
  form_password_not_strong_enough: 'authPasswordWeak',
  form_password_pwned: 'authPasswordCompromised',
  session_exists: 'authSessionExists',
  verification_failed: 'authVerificationFailed',
  too_many_requests: 'authRateLimited',
  rate_limit_exceeded: 'authRateLimited',
};

type SignUpLike = {
  create: (params: { emailAddress: string; password: string }) => Promise<SignUpLike>;
  prepareEmailAddressVerification: (params: { strategy: 'email_code' }) => Promise<unknown>;
  attemptEmailAddressVerification: (params: {
    code: string;
  }) => Promise<{ createdSessionId?: string | null }>;
  createdSessionId?: string | null;
};

type SignInLike = {
  create: (params: {
    identifier: string;
    password?: string;
    strategy?: 'reset_password_email_code';
  }) => Promise<SignInLike>;
  prepareFirstFactor: (params: {
    strategy: 'email_code' | 'reset_password_email_code';
    emailAddressId: string;
  }) => Promise<unknown>;
  // Clerk 4's public types only describe phone second factors, while the
  // development instance can return an email_code second factor at runtime.
  prepareSecondFactor?: (...args: any[]) => Promise<unknown>;
  attemptFirstFactor: (params: {
    strategy: 'email_code' | 'reset_password_email_code';
    code: string;
    password?: string;
  }) => Promise<{ createdSessionId?: string | null }>;
  attemptSecondFactor?: (...args: any[]) => Promise<{ createdSessionId?: string | null }>;
  status?: string | null;
  supportedFirstFactors?: ClerkEmailFactorLike[] | null;
  supportedSecondFactors?: ClerkEmailFactorLike[] | null;
  createdSessionId?: string | null;
};

export async function beginSignUp(
  signUp: SignUpLike,
  { email, password }: { email: string; password: string },
): Promise<AuthFlowResult> {
  const nextSignUp = await signUp.create({ emailAddress: email, password });
  await nextSignUp.prepareEmailAddressVerification({ strategy: 'email_code' });
  return { kind: 'awaiting_email_code' };
}

export async function completeSignUp(
  signUp: SignUpLike,
  { code }: { code: string },
): Promise<AuthFlowResult> {
  const nextSignUp = await signUp.attemptEmailAddressVerification({ code });
  const sessionId = nextSignUp.createdSessionId ?? signUp.createdSessionId;
  if (!sessionId) {
    throw new Error('Clerk did not return a session after sign up.');
  }

  return { kind: 'complete', sessionId };
}

export async function beginSignIn(
  signIn: SignInLike,
  { email, password }: { email: string; password: string },
): Promise<AuthFlowResult> {
  const nextSignIn = await signIn.create({ identifier: email, password });
  if (nextSignIn.createdSessionId) {
    return { kind: 'complete', sessionId: nextSignIn.createdSessionId };
  }

  if (nextSignIn.status === 'needs_new_password') {
    return { kind: 'requires_password_reset' };
  }

  const secondFactorEmailCode = findEmailCodeFactor(nextSignIn.supportedSecondFactors ?? []);
  if (nextSignIn.status === 'needs_second_factor' && secondFactorEmailCode) {
    if (!nextSignIn.prepareSecondFactor) {
      throw new Error('Clerk cannot prepare the required email verification step.');
    }
    await nextSignIn.prepareSecondFactor({
      strategy: 'email_code',
      emailAddressId: secondFactorEmailCode.emailAddressId,
    });
    return { kind: 'awaiting_second_factor_email_code' };
  }

  const emailCodeFactor = findEmailCodeFactor(nextSignIn.supportedFirstFactors ?? []);
  if (nextSignIn.status === 'needs_first_factor' && emailCodeFactor) {
    await nextSignIn.prepareFirstFactor({
      strategy: 'email_code',
      emailAddressId: emailCodeFactor.emailAddressId,
    });
    return { kind: 'awaiting_email_code' };
  }

  throw new Error('Clerk asked for an unsupported sign-in step.');
}

export async function completeSignInEmailCode(
  signIn: SignInLike,
  {
    code,
    factor = 'first',
  }: {
    code: string;
    factor?: 'first' | 'second';
  },
): Promise<AuthFlowResult> {
  if (factor === 'second' && !signIn.attemptSecondFactor) {
    throw new Error('Clerk cannot complete the required email verification step.');
  }
  const nextSignIn =
    factor === 'second'
      ? await signIn.attemptSecondFactor!({ strategy: 'email_code', code })
      : await signIn.attemptFirstFactor({ strategy: 'email_code', code });
  const sessionId = nextSignIn.createdSessionId ?? signIn.createdSessionId;
  if (!sessionId) {
    throw new Error('Clerk did not return a session after sign in.');
  }

  return { kind: 'complete', sessionId };
}

export async function beginForgotPassword(
  signIn: SignInLike,
  { email }: { email: string },
): Promise<AuthFlowResult> {
  await signIn.create({
    identifier: email,
    strategy: 'reset_password_email_code',
  });
  return { kind: 'awaiting_email_code' };
}

export async function completeForgotPassword(
  signIn: SignInLike,
  { code, password }: { code: string; password: string },
): Promise<AuthFlowResult> {
  const nextSignIn = await signIn.attemptFirstFactor({
    strategy: 'reset_password_email_code',
    code,
    password,
  });
  const sessionId = nextSignIn.createdSessionId ?? signIn.createdSessionId;
  if (!sessionId) {
    throw new Error('Clerk did not return a session after password reset.');
  }

  return { kind: 'complete', sessionId };
}

export function findEmailCodeFactor(factors: ClerkEmailFactorLike[]) {
  return factors.find(
    (factor): factor is ClerkEmailFactorLike & { emailAddressId: string } =>
      factor.strategy === 'email_code' && Boolean(factor.emailAddressId),
  );
}

export function findResetPasswordEmailFactor(factors: ClerkEmailFactorLike[]) {
  return factors.find(
    (factor): factor is ClerkEmailFactorLike & { emailAddressId: string } =>
      factor.strategy === 'reset_password_email_code' && Boolean(factor.emailAddressId),
  );
}

export type EmailCodeResendRequest =
  | { kind: 'sign_up'; signUp: SignUpLike }
  | { kind: 'first_factor' | 'second_factor' | 'password_reset'; signIn: SignInLike };

// Re-prepare the current verification. Creating a new sign-in/up here would
// discard the verified password or the registration attempt.
export async function resendEmailCode(request: EmailCodeResendRequest): Promise<void> {
  if (request.kind === 'sign_up') {
    await request.signUp.prepareEmailAddressVerification({ strategy: 'email_code' });
    return;
  }
  const { signIn } = request;
  if (request.kind === 'second_factor') {
    const factor = findEmailCodeFactor(signIn.supportedSecondFactors ?? []);
    if (!factor || !signIn.prepareSecondFactor) {
      throw new Error('Email verification is unavailable.');
    }
    await signIn.prepareSecondFactor({
      strategy: 'email_code',
      emailAddressId: factor.emailAddressId,
    });
    return;
  }
  const factor =
    request.kind === 'password_reset'
      ? findResetPasswordEmailFactor(signIn.supportedFirstFactors ?? [])
      : findEmailCodeFactor(signIn.supportedFirstFactors ?? []);
  if (!factor) throw new Error('Email verification is unavailable.');
  await signIn.prepareFirstFactor({
    strategy: request.kind === 'password_reset' ? 'reset_password_email_code' : 'email_code',
    emailAddressId: factor.emailAddressId,
  });
}

export const EMAIL_RESEND_COOLDOWN_SECONDS = 60;

export function getEmailResendRemaining(deadline: number, now: number): number {
  return Math.max(0, Math.ceil((deadline - now) / 1000));
}

export function getClerkRateLimitSeconds(error: unknown): number | null {
  if (!isObject(error)) return null;
  const limited =
    error.status === 429 ||
    hasClerkErrorCode(error, 'too_many_requests') ||
    hasClerkErrorCode(error, 'rate_limit_exceeded');
  if (!limited) return null;
  // ClerkAPIResponseError.retryAfter is the Retry-After header, in seconds.
  return typeof error.retryAfter === 'number' &&
    Number.isFinite(error.retryAfter) &&
    error.retryAfter > 0
    ? Math.max(EMAIL_RESEND_COOLDOWN_SECONDS, Math.ceil(error.retryAfter))
    : 60;
}

export function getClerkErrorMessage(
  error: unknown,
  fallback: string,
  translate?: (key: string) => string,
  loginCredentials = false,
) {
  if (!translate || !isObject(error)) return fallback;
  if (getClerkRateLimitSeconds(error) !== null) return translate('entry.authRateLimited');
  const firstError: unknown = Array.isArray(error.errors) ? error.errors[0] : null;
  if (!isObject(firstError) || typeof firstError.code !== 'string') return fallback;
  const code = firstError.code;
  // Give identical login feedback for an unknown account and a wrong password.
  // Password-reset obscuring is handled before this helper is called.
  if (loginCredentials && ['form_identifier_not_found', 'form_password_incorrect'].includes(code)) {
    return translate('entry.authInvalidCredentials');
  }
  const key = Object.prototype.hasOwnProperty.call(CLERK_ERROR_KEYS, code)
    ? CLERK_ERROR_KEYS[code]
    : undefined;
  // Never render provider text: it may be English or contain internal details.
  return key ? translate(`entry.${key}`) : fallback;
}

export function getObscuredIdentifierTransition(
  mode: 'login' | 'register' | 'forgot_password',
  phase: 'credentials' | 'email_code' | 'second_factor_code' | 'reset_code',
  error: unknown,
): ObscuredIdentifierTransition | null {
  if (phase !== 'credentials') return null;

  if (mode === 'forgot_password' && hasClerkErrorCode(error, 'form_identifier_not_found')) {
    return { phase: 'reset_code', status: 'reset_code_sent' };
  }

  return null;
}

function hasClerkErrorCode(error: unknown, expectedCode: string) {
  if (!isObject(error) || !Array.isArray(error.errors)) return false;
  return error.errors.some((candidate) => isObject(candidate) && candidate.code === expectedCode);
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}
