import { jest } from '@jest/globals';
import { convexTest } from 'convex-test';
import { makeFunctionReference } from 'convex/server';
import { ConvexError, convexToJson, jsonToConvex } from 'convex/values';
import { internalAction } from './_generated/server';
import { SAFE_PROVIDER_ERROR_CODES, sanitizeProviderError } from './clerkEmail';
import schema from './schema';

const sendMock = jest.fn(async () => ({ envId: 'fixture-only-no-network' }));
jest.unstable_mockModule('./aliyunDirectMail', () => ({ sendAliyunDirectMail: sendMock }));
const modules = {
  './_generated/server.js': () => import('./_generated/server.js'),
  './aliyunEmailAction.ts': () => import('./aliyunEmailAction'),
  './emailDelivery.ts': () => import('./emailDelivery'),
  './diagnosticProbe.ts': async () => ({
    run: internalAction({
      args: {},
      handler: async (ctx) => {
        try {
          await ctx.runAction(send, {
            recipient: 'candidate@example.com',
            subject: 'Verify email',
            textBody: 'Fixture code',
          });
          return null;
        } catch (error) {
          if (!(error instanceof ConvexError)) throw error;
          const transportedData = jsonToConvex(
            JSON.parse(JSON.stringify(convexToJson(error.data))),
          );
          return {
            data: error.data,
            code: sanitizeProviderError(error),
            transportedCode: sanitizeProviderError(new ConvexError(transportedData)),
            renderedError: String(error),
          };
        }
      },
    }),
  }),
};
const send = makeFunctionReference<
  'action',
  { recipient: string; subject: string; textBody: string }
>('aliyunEmailAction:send');
const values = {
  TTOWN_EMAIL_MODE: 'aliyun',
  TTOWN_EMAIL_DAILY_LIMIT: '200',
  TTOWN_EMAIL_RECIPIENT_DAILY_LIMIT: '5',
  ALIYUN_DM_ACCESS_KEY_ID: 'fixture-only',
  ALIYUN_DM_ACCESS_KEY_SECRET: 'fixture-only',
  ALIYUN_DM_ACCOUNT_NAME: 'auth@example.com',
  ALIYUN_DM_ENDPOINT: 'dm.aliyuncs.com',
  TTOWN_WAITLIST_CANARY_EMAIL: '',
};
let previous: Record<string, string | undefined>;
beforeEach(() => {
  previous = Object.fromEntries(Object.keys(values).map((k) => [k, process.env[k]]));
  Object.assign(process.env, values);
  sendMock.mockClear();
});

test.each<[string, string]>([
  ...SAFE_PROVIDER_ERROR_CODES.map((code): [string, string] => [code, code]),
  ['MISSING_ENV_ID', 'provider_response_invalid'],
  ['InvalidAccessKeyId.NotFound', 'provider_authentication_failed'],
  ['ECONNRESET', 'provider_network_failed'],
  ['opaque-unknown-error', 'provider_request_failed'],
])('nested action preserves only the safe classification of %s', async (code, expected) => {
  const t = convexTest(schema, modules);
  await t.run((ctx) =>
    ctx.db.insert('campusRequests', {
      tokenIdentifier: 'test|diagnostic',
      verifiedEmail: 'candidate@example.com',
      verifiedEmailDomain: 'example.com',
      homeUniversityId: 'unknown',
      status: 'withdrawn',
      createdAt: 1,
      updatedAt: 1,
    }),
  );
  sendMock.mockRejectedValueOnce(
    Object.assign(new Error('DO_NOT_DISCLOSE address@example.test OTP 987654 fixture-secret'), {
      code,
    }),
  );
  const result = await t.action(makeFunctionReference<'action'>('diagnosticProbe:run'), {});
  expect(result).toMatchObject({
    data: JSON.stringify({ code: expected }),
    code: expected,
    transportedCode: expected,
  });
  expect(JSON.parse(result.data)).toEqual({ code: expected });
  expect(sendMock).toHaveBeenCalledTimes(1);
  const disclosure = JSON.stringify(result);
  for (const forbidden of ['DO_NOT_DISCLOSE', 'address@example.test', '987654', 'fixture-secret']) {
    expect(disclosure).not.toContain(forbidden);
  }
});
afterEach(() => {
  for (const [k, v] of Object.entries(previous)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
});
test('provider action rejects closed intake candidates before contacting the provider', async () => {
  const t = convexTest(schema, modules);
  await expect(
    t.action(send, {
      recipient: 'candidate@example.com',
      subject: 'Verify email',
      textBody: 'Fixture code',
    }),
  ).rejects.toThrow('Invalid transactional email recipient');
  expect(sendMock).not.toHaveBeenCalled();
});
test('provider action accepts an existing withdrawn candidate while intake is closed', async () => {
  const t = convexTest(schema, modules);
  await t.run((ctx) =>
    ctx.db.insert('campusRequests', {
      tokenIdentifier: 'test|candidate',
      verifiedEmail: 'candidate@example.com',
      verifiedEmailDomain: 'example.com',
      homeUniversityId: 'unknown',
      status: 'withdrawn',
      createdAt: 1,
      updatedAt: 1,
    }),
  );
  await t.action(send, {
    recipient: 'candidate@example.com',
    subject: 'Verify email',
    textBody: 'Fixture code',
  });
  expect(sendMock).toHaveBeenCalledTimes(1);
  expect(sendMock.mock.calls[0]).toEqual([
    expect.any(Object),
    { recipient: 'candidate@example.com', subject: 'Verify email', textBody: 'Fixture code' },
  ]);
});
