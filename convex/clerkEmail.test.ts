import { jest } from '@jest/globals';
import {
  CLERK_EMAIL_TEMPLATE_IDS,
  EmailDeliveryError,
  executeEmailDelivery,
  parseClerkEmailCreatedEvent,
  readEmailRuntimeConfig,
  sanitizeProviderError,
  SAFE_PROVIDER_ERROR_CODES,
  validateDeliveryMode,
} from './clerkEmail';

function emailEvent(overrides: Record<string, unknown> = {}) {
  return {
    type: 'email.created',
    object: 'event',
    event_attributes: {
      http_request: { client_ip: '203.0.113.10', user_agent: 'Clerk webhook test' },
    },
    data: {
      id: 'ema_test123',
      object: 'email',
      slug: 'verification_code',
      from_email_name: 'T-Town',
      to_email_address: 'student@mails.tsinghua.edu.cn',
      email_address_id: 'idn_test123',
      user_id: null,
      subject: 'Verify your email',
      body: '<p>Your code is 424242</p>',
      body_plain: 'Your code is 424242',
      status: 'queued',
      data: { otp_code: '424242' },
      delivered_by_clerk: true,
      ...overrides,
    },
  };
}

describe('Clerk transactional email validation', () => {
  test('accepts the official email.created shape for the exact supported templates', () => {
    expect(CLERK_EMAIL_TEMPLATE_IDS).toEqual(['verification_code', 'reset_password_code']);
    expect(parseClerkEmailCreatedEvent(emailEvent())).toEqual({
      messageId: 'ema_test123',
      templateId: 'verification_code',
      recipient: 'student@mails.tsinghua.edu.cn',
      sourceIp: '203.0.113.10',
      subject: 'Verify your email',
      htmlBody: '<p>Your code is 424242</p>',
      deliveredByClerk: true,
    });
    expect(
      parseClerkEmailCreatedEvent(
        emailEvent({ slug: 'reset_password_code', body: undefined, body_plain: 'Reset 424242' }),
      ),
    ).toMatchObject({ templateId: 'reset_password_code', textBody: 'Reset 424242' });
  });

  test.each([
    'person@gmail.com',
    'student@mail.tsinghua.org.cn',
    'student@unlisted.tsinghua.edu.cn',
    'student@subdomain.pku.edu.cn',
  ])(
    'parses any syntactically valid single recipient %s and leaves eligibility to the server-side query',
    (recipient) => {
      expect(
        parseClerkEmailCreatedEvent(emailEvent({ to_email_address: recipient })),
      ).toMatchObject({ recipient });
    },
  );

  test('normalizes the parsed recipient without changing eligibility semantics', () => {
    expect(
      parseClerkEmailCreatedEvent(emailEvent({ to_email_address: '  Person@Gmail.COM ' })),
    ).toMatchObject({ recipient: 'person@gmail.com' });
  });

  test.each([
    'person@gmail.com,attacker@example.com',
    'person@gmail.com attacker@example.com',
    'not-an-email',
    '@example.com',
    'user@',
    'a@b@c.com',
    '',
  ])('rejects malformed recipient %s', (recipient) => {
    expect(parseClerkEmailCreatedEvent(emailEvent({ to_email_address: recipient }))).toBeNull();
  });

  test.each(['invitation', 'magic_link', 'organization_invitation', null, undefined])(
    'fails closed for template %s',
    (slug) => {
      expect(parseClerkEmailCreatedEvent(emailEvent({ slug }))).toBeNull();
    },
  );

  test.each([
    { email_address_id: null },
    { subject: undefined },
    { body: undefined, body_plain: undefined },
    { delivered_by_clerk: undefined },
    { from_email_name: undefined },
  ])('fails closed for incomplete email.created data %#', (overrides) => {
    expect(parseClerkEmailCreatedEvent(emailEvent(overrides))).toBeNull();
  });

  test.each(['', 'not-an-ip', '203.0.113.10 attacker'])(
    'rejects an invalid signed client_ip value %s',
    (clientIp) => {
      const event = emailEvent();
      event.event_attributes.http_request.client_ip = clientIp;
      expect(parseClerkEmailCreatedEvent(event)).toBeNull();
    },
  );

  test('requires Clerk delivery in shadow and requires delegated delivery in aliyun mode', () => {
    const clerkDelivered = parseClerkEmailCreatedEvent(emailEvent())!;
    const delegated = parseClerkEmailCreatedEvent(emailEvent({ delivered_by_clerk: false }))!;
    expect(validateDeliveryMode(clerkDelivered, 'shadow')).toBe('ready');
    expect(validateDeliveryMode(clerkDelivered, 'aliyun')).toBe('clerk_delivery_mismatch');
    expect(validateDeliveryMode(delegated, 'aliyun')).toBe('ready');
    expect(validateDeliveryMode(delegated, 'shadow')).toBe('clerk_delivery_mismatch');
  });

  test('does not require or expose provider credentials in shadow mode', () => {
    expect(
      readEmailRuntimeConfig({
        TTOWN_EMAIL_MODE: 'shadow',
        TTOWN_EMAIL_DAILY_LIMIT: '200',
        TTOWN_EMAIL_RECIPIENT_DAILY_LIMIT: '5',
      }),
    ).toEqual({ mode: 'shadow', dailyLimit: 200, recipientDailyLimit: 5, sourceTemplateDailyLimit: 100 });
  });

  test('beta settings use explicit 1200 total / 600 shared-IP allowances', () => {
    expect(readEmailRuntimeConfig({
      TTOWN_EMAIL_MODE: 'shadow',
      TTOWN_EMAIL_DAILY_LIMIT: '1200',
      TTOWN_EMAIL_RECIPIENT_DAILY_LIMIT: '5',
      TTOWN_EMAIL_SOURCE_TEMPLATE_DAILY_LIMIT: '600',
    })).toEqual({ mode: 'shadow', dailyLimit: 1200, recipientDailyLimit: 5, sourceTemplateDailyLimit: 600 });
  });

  test('raising the global budget alone does not raise the default shared-IP allowance', () => {
    expect(readEmailRuntimeConfig({
      TTOWN_EMAIL_MODE: 'shadow',
      TTOWN_EMAIL_DAILY_LIMIT: '1200',
      TTOWN_EMAIL_RECIPIENT_DAILY_LIMIT: '5',
    }).sourceTemplateDailyLimit).toBe(100);
  });

  test.each([
    ['TTOWN_EMAIL_DAILY_LIMIT', '1201', 'between 1 and 1200'],
    ['TTOWN_EMAIL_RECIPIENT_DAILY_LIMIT', '6', 'between 1 and 5'],
    ['TTOWN_EMAIL_SOURCE_TEMPLATE_DAILY_LIMIT', '601', 'between 1 and 600'],
    ['TTOWN_EMAIL_SOURCE_TEMPLATE_DAILY_LIMIT', '0', 'between 1 and 600'],
    ['TTOWN_EMAIL_SOURCE_TEMPLATE_DAILY_LIMIT', '1.5', 'positive integer'],
    ['TTOWN_EMAIL_SOURCE_TEMPLATE_DAILY_LIMIT', '', 'positive integer'],
  ])('rejects %s above the project hard limit', (name, value, message) => {
    expect(() =>
      readEmailRuntimeConfig({
        TTOWN_EMAIL_MODE: 'shadow',
        TTOWN_EMAIL_DAILY_LIMIT: '200',
        TTOWN_EMAIL_RECIPIENT_DAILY_LIMIT: '5',
        [name]: value,
      }),
    ).toThrow(message);
  });

  test('rejects a non-Alibaba DirectMail endpoint without echoing it', () => {
    const unsafeEndpoint = 'attacker.example.com';
    const env = {
      TTOWN_EMAIL_MODE: 'aliyun',
      TTOWN_EMAIL_DAILY_LIMIT: '200',
      TTOWN_EMAIL_RECIPIENT_DAILY_LIMIT: '5',
      ALIYUN_DM_ACCESS_KEY_ID: 'test-access-key-id',
      ALIYUN_DM_ACCESS_KEY_SECRET: 'test-access-key-secret',
      ALIYUN_DM_ACCOUNT_NAME: 'noreply@example.com',
      ALIYUN_DM_ENDPOINT: unsafeEndpoint,
    };
    expect(() => readEmailRuntimeConfig(env)).toThrow(
      'ALIYUN_DM_ENDPOINT must be an Alibaba Cloud DirectMail host name.',
    );
    try {
      readEmailRuntimeConfig(env);
    } catch (error) {
      expect(String(error)).not.toContain(unsafeEndpoint);
    }
  });
});

describe('email delivery orchestration and redaction', () => {
  test.each(SAFE_PROVIDER_ERROR_CODES)('preserves exact sanitized code %s', (code) => {
    for (const error of [
      { code },
      { data: { code } },
      { data: JSON.stringify({ code }) },
      { cause: { data: { Code: code } } },
    ]) {
      expect(sanitizeProviderError(error)).toBe(code);
    }
  });

  test('never treats raw messages or arbitrary structured data as safe codes', () => {
    expect(sanitizeProviderError({ message: 'provider_timeout secret-value' })).toBe(
      'provider_request_failed',
    );
    expect(
      sanitizeProviderError({ data: { message: 'provider_authentication_failed secret-value' } }),
    ).toBe('provider_request_failed');
    expect(sanitizeProviderError({ data: { code: 'unknown-opaque-secret' } })).toBe(
      'provider_request_failed',
    );
    expect(sanitizeProviderError({ data: '{"message":"provider_timeout secret-value"}' })).toBe(
      'provider_request_failed',
    );
    expect(sanitizeProviderError({ data: '{"code":"provider_timeout","message":"secret"}' })).toBe(
      'provider_request_failed',
    );
  });

  test('shadow audit never invokes the provider', async () => {
    const send = jest.fn(async () => 'env_should_not_exist');
    await expect(
      executeEmailDelivery({
        reserve: async () => ({ kind: 'shadowed', retry: false }),
        send,
        markSent: jest.fn(async () => undefined),
        markIndeterminate: jest.fn(async () => undefined),
        log: jest.fn(),
      }),
    ).resolves.toEqual({ kind: 'shadowed', retry: false });
    expect(send).not.toHaveBeenCalled();
  });

  test('an ambiguous provider failure is terminally indeterminate with only a sanitized code', async () => {
    const sensitiveError = Object.assign(
      new Error('OTP 424242 for student@mails.tsinghua.edu.cn using secret-value'),
      { code: 'ProviderTimeout' },
    );
    const markIndeterminate = jest.fn(async () => ({ updated: true }));
    const log = jest.fn();
    await expect(
      executeEmailDelivery({
        reserve: async () => ({ kind: 'ready', retry: false }),
        send: async () => {
          throw sensitiveError;
        },
        markSent: jest.fn(async () => undefined),
        markIndeterminate,
        log,
      }),
    ).rejects.toEqual(new EmailDeliveryError('provider_delivery_failed'));
    expect(markIndeterminate).toHaveBeenCalledWith('provider_timeout');
    expect(log).toHaveBeenCalledWith('provider_delivery_failed');
    const persistedOrLogged = JSON.stringify([markIndeterminate.mock.calls, log.mock.calls]);
    expect(persistedOrLogged).not.toContain('424242');
    expect(persistedOrLogged).not.toContain('student@mails.tsinghua.edu.cn');
    expect(persistedOrLogged).not.toContain('secret-value');
  });

  test('sanitizes provider errors without copying raw messages', () => {
    expect(sanitizeProviderError({ code: 'InvalidAccessKeyId.NotFound', message: 'secret' })).toBe(
      'provider_authentication_failed',
    );
    expect(sanitizeProviderError({ code: 'MISSING_ENV_ID' })).toBe('provider_response_invalid');
    expect(sanitizeProviderError({ cause: { code: 'ECONNRESET' } })).toBe(
      'provider_network_failed',
    );
    expect(sanitizeProviderError({ statusCode: 400 })).toBe('provider_rejected_request');
    expect(sanitizeProviderError({ data: { Code: 'InternalError' } })).toBe('provider_unavailable');
    expect(sanitizeProviderError(new Error('student@example.com OTP 424242'))).toBe(
      'provider_request_failed',
    );
  });
});
