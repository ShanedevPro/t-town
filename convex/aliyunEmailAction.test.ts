import { jest } from '@jest/globals';
import { convexTest } from 'convex-test';
import { makeFunctionReference } from 'convex/server';
import DmClient from '@alicloud/dm20151123';
import { resolveDmClientConstructor } from './aliyunDirectMail';
import schema from './schema';
import { runtimeReceipt, validateAliyunActionMessage } from './aliyunEmailAction';

describe('Aliyun transactional email Node action boundary', () => {
  test('accepts one already-normalized supported-campus message', () => {
    expect(
      validateAliyunActionMessage({
        recipient: 'student@mails.tsinghua.edu.cn',
        subject: 'Verify your email',
        htmlBody: '<p>Code 424242</p>',
      }),
    ).toEqual({
      recipient: 'student@mails.tsinghua.edu.cn',
      subject: 'Verify your email',
      htmlBody: '<p>Code 424242</p>',
    });
  });

  test.each([
    {
      recipient: 'student@example.com;attacker@example.com',
      subject: 'Verify your email',
      textBody: 'Code 424242',
    },
    {
      recipient: 'Student@mails.tsinghua.edu.cn',
      subject: 'Verify your email',
      textBody: 'Code 424242',
    },
    {
      recipient: 'student@mails.tsinghua.edu.cn',
      subject: 'Verify\r\nBcc: attacker@example.com',
      textBody: 'Code 424242',
    },
    {
      recipient: 'student@mails.tsinghua.edu.cn',
      subject: 'Verify your email',
      htmlBody: '<p>Code 424242</p>',
      textBody: 'Code 424242',
    },
  ])('rejects data outside the validated HTTP action contract', (message) => {
    expect(() => validateAliyunActionMessage(message)).toThrow();
  });
});

test('accepts a normalized candidate address for separate server eligibility validation', () => {
  expect(
    validateAliyunActionMessage({
      recipient: 'candidate@example.com',
      subject: 'Verify email',
      textBody: 'Code 424242',
    }).recipient,
  ).toBe('candidate@example.com');
});

describe('internal Node runtime receipt', () => {
  const settings = {
    TTOWN_EMAIL_MODE: 'aliyun',
    TTOWN_EMAIL_DAILY_LIMIT: '200',
    TTOWN_EMAIL_RECIPIENT_DAILY_LIMIT: '5',
    TTOWN_EMAIL_SOURCE_TEMPLATE_DAILY_LIMIT: '60',
    ALIYUN_DM_ACCESS_KEY_ID: 'DO_NOT_DISCLOSE_fixture_key',
    ALIYUN_DM_ACCESS_KEY_SECRET: 'DO_NOT_DISCLOSE_fixture_secret',
    ALIYUN_DM_ACCOUNT_NAME: 'fixture-only@example.test',
    ALIYUN_DM_ENDPOINT: 'dm.aliyuncs.com',
  };
  let previous: Record<string, string | undefined>;
  let send: ReturnType<typeof jest.spyOn>;
  beforeEach(() => {
    previous = Object.fromEntries(Object.keys(settings).map((key) => [key, process.env[key]]));
    Object.assign(process.env, settings);
    send = jest
      .spyOn(resolveDmClientConstructor(DmClient).prototype, 'singleSendMail')
      .mockRejectedValue(new Error('Provider calls forbidden in receipt tests'));
  });
  afterEach(() => {
    send.mockRestore();
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
  async function receipt() {
    const t = convexTest(schema, {
      './_generated/server.js': () => import('./_generated/server.js'),
      './aliyunEmailAction.ts': () => import('./aliyunEmailAction'),
    });
    const before = await t.run((ctx) => ctx.db.query('clerkEmailDeliveries').collect());
    const result = await t.action(
      makeFunctionReference<'action'>('aliyunEmailAction:runtimeReceipt'),
      {},
    );
    expect(await t.run((ctx) => ctx.db.query('clerkEmailDeliveries').collect())).toEqual(before);
    expect(send).not.toHaveBeenCalled();
    expect(JSON.stringify(result)).not.toContain('DO_NOT_DISCLOSE');
    expect(JSON.stringify(result)).not.toContain('fixture-only@example.test');
    expect(Object.keys(result).sort()).toEqual([
      'aliyunModeEnabled',
      'marker',
      'requiredSettings',
      'runtimeConfigurationValid',
      'sdkConstructorAvailable',
    ]);
    expect(Object.keys(result.requiredSettings).sort()).toEqual(
      Object.keys(settings)
        .filter((key) => key.startsWith('ALIYUN_DM_'))
        .sort(),
    );
    return result;
  }
  test('is internal-only and returns fixed safe flags using the actual SDK constructor', async () => {
    expect((runtimeReceipt as unknown as { isInternal: boolean }).isInternal).toBe(true);
    expect(await receipt()).toEqual({
      marker: 'ttown-mail-node-receipt-v1',
      requiredSettings: Object.fromEntries(
        Object.keys(settings)
          .filter((key) => key.startsWith('ALIYUN_DM_'))
          .map((key) => [key, true]),
      ),
      aliyunModeEnabled: true,
      runtimeConfigurationValid: true,
      sdkConstructorAvailable: true,
    });
  });
  test('missing settings do not expose parser errors or prevent basic Node/SDK receipt', async () => {
    process.env.ALIYUN_DM_ACCESS_KEY_SECRET = '   ';
    expect(await receipt()).toMatchObject({
      requiredSettings: { ALIYUN_DM_ACCESS_KEY_SECRET: false },
      aliyunModeEnabled: true,
      runtimeConfigurationValid: false,
      sdkConstructorAvailable: true,
    });
  });
  test('distinguishes shadow mode from a valid Aliyun sender configuration', async () => {
    process.env.TTOWN_EMAIL_MODE = 'shadow';
    expect(await receipt()).toMatchObject({
      aliyunModeEnabled: false,
      runtimeConfigurationValid: true,
      sdkConstructorAvailable: true,
    });
  });
  test('malformed configuration reports only false validity, not its value', async () => {
    process.env.ALIYUN_DM_ENDPOINT = 'DO_NOT_DISCLOSE.invalid.test';
    expect(await receipt()).toMatchObject({
      aliyunModeEnabled: true,
      runtimeConfigurationValid: false,
      sdkConstructorAvailable: true,
    });
  });
});
