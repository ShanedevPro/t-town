import { resources } from '../../i18n/resources';
import { jest } from '@jest/globals';

import {
  beginForgotPassword,
  beginSignIn,
  beginSignUp,
  completeForgotPassword,
  completeSignInEmailCode,
  completeSignUp,
  findEmailCodeFactor,
  findResetPasswordEmailFactor,
  getClerkErrorMessage,
  getObscuredIdentifierTransition,
  resendEmailCode,
  getEmailResendRemaining,
  getClerkRateLimitSeconds,
} from './authFlow';

describe('auth flow helpers', () => {
  test('starts sign up by sending a verification code', async () => {
    const signUp: any = {};
    signUp.create = jest.fn(async () => signUp);
    signUp.prepareEmailAddressVerification = jest.fn(async () => signUp);

    await expect(
      beginSignUp(signUp, {
        email: 'ada@mails.tsinghua.edu.cn',
        password: 'TtownCampus-May2026-47!',
      }),
    ).resolves.toEqual({ kind: 'awaiting_email_code' });

    expect(signUp.create).toHaveBeenCalledWith({
      emailAddress: 'ada@mails.tsinghua.edu.cn',
      password: 'TtownCampus-May2026-47!',
    });
    expect(signUp.prepareEmailAddressVerification).toHaveBeenCalledWith({ strategy: 'email_code' });
  });

  test('completes sign up after verifying the email code', async () => {
    const signUp: any = {
      attemptEmailAddressVerification: jest.fn(async () => ({
        createdSessionId: 'sess_123',
      })),
    };

    await expect(completeSignUp(signUp, { code: '424242' })).resolves.toEqual({
      kind: 'complete',
      sessionId: 'sess_123',
    });

    expect(signUp.attemptEmailAddressVerification).toHaveBeenCalledWith({ code: '424242' });
  });

  test('starts sign in with password and immediately activates an established session', async () => {
    const signIn: any = {
      create: jest.fn(async () => ({
        status: 'complete',
        createdSessionId: 'sess_321',
      })),
      prepareFirstFactor: jest.fn(),
    };

    await expect(
      beginSignIn(signIn, {
        email: 'ada@mails.tsinghua.edu.cn',
        password: 'TtownCampus-May2026-47!',
      }),
    ).resolves.toEqual({ kind: 'complete', sessionId: 'sess_321' });

    expect(signIn.create).toHaveBeenCalledWith({
      identifier: 'ada@mails.tsinghua.edu.cn',
      password: 'TtownCampus-May2026-47!',
    });
    expect(signIn.prepareFirstFactor).not.toHaveBeenCalled();
  });

  test('starts sign in with password and sends an email code when Clerk asks for it', async () => {
    const signIn: any = {};
    signIn.create = jest.fn(async () => ({
      status: 'needs_first_factor',
      supportedFirstFactors: [{ strategy: 'email_code', emailAddressId: 'email_123' }],
      prepareFirstFactor: async (params: { strategy: string; emailAddressId: string }) => {
        expect(params).toEqual({
          strategy: 'email_code',
          emailAddressId: 'email_123',
        });
        return signIn;
      },
    }));

    await expect(
      beginSignIn(signIn, {
        email: 'ada@mails.tsinghua.edu.cn',
        password: 'TtownCampus-May2026-47!',
      }),
    ).resolves.toEqual({ kind: 'awaiting_email_code' });
  });

  test('starts a second-factor email code after password verification', async () => {
    const nextSignIn: any = {
      status: 'needs_second_factor',
      supportedSecondFactors: [{ strategy: 'email_code', emailAddressId: 'email_2fa' }],
      prepareSecondFactor: jest.fn(async () => nextSignIn),
    };
    const signIn: any = {
      create: jest.fn(async () => nextSignIn),
    };

    await expect(
      beginSignIn(signIn, {
        email: 'ada@mails.tsinghua.edu.cn',
        password: 'TtownCampus-May2026-47!',
      }),
    ).resolves.toEqual({ kind: 'awaiting_second_factor_email_code' });

    expect(nextSignIn.prepareSecondFactor).toHaveBeenCalledWith({
      strategy: 'email_code',
      emailAddressId: 'email_2fa',
    });
  });

  test('completes an email-code sign in after the verification code is entered', async () => {
    const signIn: any = {
      attemptFirstFactor: jest.fn(async () => ({ createdSessionId: 'sess_456' })),
    };

    await expect(completeSignInEmailCode(signIn, { code: '424242' })).resolves.toEqual({
      kind: 'complete',
      sessionId: 'sess_456',
    });

    expect(signIn.attemptFirstFactor).toHaveBeenCalledWith({
      strategy: 'email_code',
      code: '424242',
    });
  });

  test('completes a second-factor email-code sign in', async () => {
    const signIn: any = {
      attemptSecondFactor: jest.fn(async () => ({ createdSessionId: 'sess_2fa' })),
    };

    await expect(
      completeSignInEmailCode(signIn, { code: '424242', factor: 'second' }),
    ).resolves.toEqual({
      kind: 'complete',
      sessionId: 'sess_2fa',
    });

    expect(signIn.attemptSecondFactor).toHaveBeenCalledWith({
      strategy: 'email_code',
      code: '424242',
    });
  });

  test('starts forgot-password flow by sending a reset code', async () => {
    const signIn: any = {
      create: jest.fn(async () => ({ status: 'needs_first_factor' })),
      prepareFirstFactor: jest.fn(),
    };

    await expect(
      beginForgotPassword(signIn, { email: 'ada@mails.tsinghua.edu.cn' }),
    ).resolves.toEqual({ kind: 'awaiting_email_code' });

    expect(signIn.create).toHaveBeenCalledWith({
      identifier: 'ada@mails.tsinghua.edu.cn',
      strategy: 'reset_password_email_code',
    });
    expect(signIn.prepareFirstFactor).not.toHaveBeenCalled();
  });

  test('completes forgot-password flow with a new password', async () => {
    const signIn: any = {
      attemptFirstFactor: jest.fn(async () => ({ createdSessionId: 'sess_789' })),
    };

    await expect(
      completeForgotPassword(signIn, {
        code: '424242',
        password: 'NewPass-2026-47!',
      }),
    ).resolves.toEqual({ kind: 'complete', sessionId: 'sess_789' });

    expect(signIn.attemptFirstFactor).toHaveBeenCalledWith({
      strategy: 'reset_password_email_code',
      code: '424242',
      password: 'NewPass-2026-47!',
    });
  });

  test('finds the Clerk email-code factor helpers', () => {
    expect(
      findEmailCodeFactor([
        { strategy: 'password' },
        { strategy: 'email_code', emailAddressId: 'email_123' },
      ]),
    ).toEqual({ strategy: 'email_code', emailAddressId: 'email_123' });

    expect(
      findResetPasswordEmailFactor([
        { strategy: 'reset_password_email_code', emailAddressId: 'email_987' },
      ]),
    ).toEqual({ strategy: 'reset_password_email_code', emailAddressId: 'email_987' });
  });

  test.each([
    ['form_identifier_not_found', 'No account was found for this school email.'],
    ['form_identifier_exists', 'An account already exists for this school email.'],
    ['form_password_incorrect', 'Password is incorrect.'],
  ])('does not expose account-enumeration details for %s', (code, longMessage) => {
    expect(
      getClerkErrorMessage(
        {
          errors: [{ code, longMessage }],
        },
        'Something went wrong',
      ),
    ).toBe('Something went wrong');
  });

  test('duplicate signup stays on credentials; password recovery remains generic', () => {
    expect(
      getObscuredIdentifierTransition('register', 'credentials', {
        errors: [{ code: 'form_identifier_exists' }],
      }),
    ).toBeNull();
    expect(
      getObscuredIdentifierTransition('forgot_password', 'credentials', {
        errors: [{ code: 'form_identifier_not_found' }],
      }),
    ).toEqual({ phase: 'reset_code', status: 'reset_code_sent' });
  });

  test('does not obscure identifier errors outside their matching initial flow', () => {
    expect(
      getObscuredIdentifierTransition('login', 'credentials', {
        errors: [{ code: 'form_identifier_not_found' }],
      }),
    ).toBeNull();
    expect(
      getObscuredIdentifierTransition('register', 'email_code', {
        errors: [{ code: 'form_identifier_exists' }],
      }),
    ).toBeNull();
  });

  test.each(['zh', 'en'] as const)(
    'localizes known errors in %s without provider text',
    (language) => {
      const copy = resources[language].translation.entry;
      const translate = (key: string) =>
        copy[key.replace('entry.', '') as keyof typeof copy] as string;
      for (const [code, key] of [
        ['form_code_incorrect', 'authCodeIncorrect'],
        ['form_identifier_exists', 'authAlreadyRegistered'],
        ['form_code_expired', 'authCodeExpired'],
        ['form_password_pwned', 'authPasswordCompromised'],
        ['captcha_failed', 'authCaptchaError'],
        ['form_password_length_too_short', 'authPasswordTooShort'],
        ['form_password_not_strong_enough', 'authPasswordWeak'],
        ['verification_failed', 'authVerificationFailed'],
      ]) {
        expect(
          getClerkErrorMessage(
            { errors: [{ code, longMessage: '[CONVEX] private English details' }] },
            copy.authError,
            translate,
          ),
        ).toBe(translate(`entry.${key}`));
      }
      for (const code of ['form_password_incorrect', 'form_identifier_not_found']) {
        expect(getClerkErrorMessage({ errors: [{ code }] }, copy.authError, translate, true)).toBe(
          copy.authInvalidCredentials,
        );
        expect(getClerkErrorMessage({ errors: [{ code }] }, copy.authError, translate)).toBe(
          copy.authError,
        );
      }
      for (const code of ['unknown', '__proto__', 'constructor']) {
        expect(
          getClerkErrorMessage(
            { errors: [{ code, message: 'private' }] },
            copy.authError,
            translate,
          ),
        ).toBe(copy.authError);
      }
      expect(getClerkErrorMessage({ status: 429 }, copy.authError, translate)).toBe(
        copy.authRateLimited,
      );
    },
  );

  test('duplicate signup does not send another verification email', async () => {
    const duplicate = { errors: [{ code: 'form_identifier_exists', longMessage: 'private' }] };
    const signUp = {
      create: jest.fn(async () => { throw duplicate; }),
      prepareEmailAddressVerification: jest.fn(async () => undefined),
      attemptEmailAddressVerification: jest.fn(async () => ({})),
    };
    await expect(beginSignUp(signUp, {
      email: 'existing@stu.pku.edu.cn', password: 'test-password',
    })).rejects.toBe(duplicate);
    expect(signUp.prepareEmailAddressVerification).not.toHaveBeenCalled();
  });

  test('extracts an actionable Clerk error message or falls back cleanly', () => {
    expect(
      getClerkErrorMessage(
        {
          errors: [
            {
              code: 'form_code_incorrect',
              longMessage: 'The verification code is incorrect.',
            },
          ],
        },
        'Something went wrong',
      ),
    ).toBe('Something went wrong');

    expect(
      getClerkErrorMessage(
        {
          errors: [
            {
              code: 'unknown_clerk_error',
              longMessage: '[CONVEX Clerk] Request ID: private',
            },
          ],
        },
        'Something went wrong',
      ),
    ).toBe('Something went wrong');

    expect(getClerkErrorMessage(new Error('Broken'), 'Something went wrong')).toBe(
      'Something went wrong',
    );
    expect(
      getClerkErrorMessage(new Error('[CONVEX Clerk] Request ID: private'), 'Something went wrong'),
    ).toBe('Something went wrong');
    expect(getClerkErrorMessage(undefined, 'Something went wrong')).toBe('Something went wrong');
  });
});

describe('email verification resend', () => {
  test('resends registration on the existing attempt without creating another account', async () => {
    const signUp: any = {
      create: jest.fn(),
      prepareEmailAddressVerification: jest.fn(async () => undefined),
      attemptEmailAddressVerification: jest.fn(),
    };
    await resendEmailCode({ kind: 'sign_up', signUp });
    expect(signUp.prepareEmailAddressVerification).toHaveBeenCalledWith({ strategy: 'email_code' });
    expect(signUp.create).not.toHaveBeenCalled();
    expect(signUp.attemptEmailAddressVerification).not.toHaveBeenCalled();
  });

  test.each([
    ['first_factor', 'email_code', 'email_login'],
    ['password_reset', 'reset_password_email_code', 'email_reset'],
  ] as const)('resends %s to its matching first factor', async (kind, strategy, emailAddressId) => {
    const signIn: any = {
      create: jest.fn(),
      supportedFirstFactors: [
        { strategy: 'password' },
        { strategy: 'email_code', emailAddressId: 'email_login' },
        { strategy: 'reset_password_email_code', emailAddressId: 'email_reset' },
      ],
      prepareFirstFactor: jest.fn(async () => undefined),
      prepareSecondFactor: jest.fn(),
      attemptFirstFactor: jest.fn(),
    };
    await resendEmailCode({ kind, signIn });
    expect(signIn.prepareFirstFactor).toHaveBeenCalledWith({ strategy, emailAddressId });
    expect(signIn.prepareSecondFactor).not.toHaveBeenCalled();
    expect(signIn.create).not.toHaveBeenCalled();
    expect(signIn.attemptFirstFactor).not.toHaveBeenCalled();
  });

  test('resends the required second factor without discarding the verified password', async () => {
    const signIn: any = {
      create: jest.fn(),
      supportedFirstFactors: [{ strategy: 'email_code', emailAddressId: 'email_wrong' }],
      supportedSecondFactors: [{ strategy: 'email_code', emailAddressId: 'email_second' }],
      prepareFirstFactor: jest.fn(),
      prepareSecondFactor: jest.fn(async () => undefined),
    };
    await resendEmailCode({ kind: 'second_factor', signIn });
    expect(signIn.prepareSecondFactor).toHaveBeenCalledWith({
      strategy: 'email_code',
      emailAddressId: 'email_second',
    });
    expect(signIn.prepareFirstFactor).not.toHaveBeenCalled();
    expect(signIn.create).not.toHaveBeenCalled();
  });

  test.each(['first_factor', 'second_factor', 'password_reset'] as const)(
    'does not guess an address or restart the flow when %s is unavailable',
    async (kind) => {
      const signIn: any = {
        create: jest.fn(),
        supportedFirstFactors: [{ strategy: 'password' }],
        supportedSecondFactors: [{ strategy: 'totp' }],
        prepareFirstFactor: jest.fn(),
        prepareSecondFactor: jest.fn(),
      };
      await expect(resendEmailCode({ kind, signIn })).rejects.toThrow();
      expect(signIn.create).not.toHaveBeenCalled();
      expect(signIn.prepareFirstFactor).not.toHaveBeenCalled();
      expect(signIn.prepareSecondFactor).not.toHaveBeenCalled();
    },
  );

  test('keeps provider failures visible to the caller without claiming successful delivery', async () => {
    const failure = { status: 429, retryAfter: 90 };
    const signUp: any = {
      prepareEmailAddressVerification: jest.fn(async () => {
        throw failure;
      }),
    };
    await expect(resendEmailCode({ kind: 'sign_up', signUp })).rejects.toBe(failure);
  });

  test('uses elapsed wall time even if timers were suspended in a background tab', () => {
    const deadline = 160000;
    expect(getEmailResendRemaining(deadline, 100000)).toBe(60);
    expect(getEmailResendRemaining(deadline, 100001)).toBe(60);
    expect(getEmailResendRemaining(deadline, 159999)).toBe(1);
    expect(getEmailResendRemaining(deadline, 160000)).toBe(0);
    expect(getEmailResendRemaining(deadline, 500000)).toBe(0);
  });

  test('honors Clerk Retry-After and provides a conservative fallback for 429', () => {
    expect(getClerkRateLimitSeconds({ status: 429, retryAfter: 90 })).toBe(90);
    expect(getClerkRateLimitSeconds({ status: 429, retryAfter: 0.5 })).toBe(60);
    expect(getClerkRateLimitSeconds({ status: 429, retryAfter: 30.2 })).toBe(60);
    expect(getClerkRateLimitSeconds({ status: 429 })).toBe(60);
    expect(getClerkRateLimitSeconds({ status: 429, retryAfter: NaN })).toBe(60);
    expect(getClerkRateLimitSeconds({ status: 429, retryAfter: -1 })).toBe(60);
    expect(getClerkRateLimitSeconds({ errors: [{ code: 'too_many_requests' }] })).toBe(60);
    expect(getClerkRateLimitSeconds({ status: 500, retryAfter: 90 })).toBeNull();
    expect(getClerkRateLimitSeconds(new Error('network failure'))).toBeNull();
  });
});
