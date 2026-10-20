import { jest } from '@jest/globals';
import { convexTest } from 'convex-test';
import { Webhook } from 'svix';
import type { ActionCtx } from './_generated/server';
import schema from './schema';
import { reserveInviteEmailQuota } from './campus/inviteEmail';
import {
  clerkUserFingerprint,
  handleClerkWebhook,
  recipientFingerprint,
  sourceFingerprint,
} from './clerkWebhook';

const oldSecret = `whsec_${Buffer.from('rotation-previous-secret-fixture!').toString('base64')}`;
const newSecret = `whsec_${Buffer.from('rotation-next-secret-fixture-only').toString('base64')}`;
const email = 'rotation-test@mails.tsinghua.edu.cn';
const env = {
  CLERK_WEBHOOK_SIGNING_SECRET: newSecret,
  TTOWN_EMAIL_FINGERPRINT_SECRET: oldSecret,
  TTOWN_ENV: 'production',
  TTOWN_EMAIL_MODE: 'aliyun',
  TTOWN_EMAIL_DAILY_LIMIT: '200',
  TTOWN_EMAIL_RECIPIENT_DAILY_LIMIT: '5',
  TTOWN_EMAIL_SOURCE_TEMPLATE_DAILY_LIMIT: '100',
  ALIYUN_DM_ACCESS_KEY_ID: 'test-only-id',
  ALIYUN_DM_ACCESS_KEY_SECRET: 'test-only-secret',
  ALIYUN_DM_ACCOUNT_NAME: 'test@example.invalid',
  ALIYUN_DM_ENDPOINT: 'dm.aliyuncs.com',
};
const previous = Object.fromEntries(Object.keys(env).map((key) => [key, process.env[key]]));
beforeEach(() => Object.assign(process.env, env));
afterEach(() => {
  for (const [key, value] of Object.entries(previous)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

const handler = (
  handleClerkWebhook as typeof handleClerkWebhook & {
    _handler: (ctx: ActionCtx, request: Request) => Promise<Response>;
  }
)._handler;

function signedRequest(event: unknown, secret = newSecret, tamper = false) {
  const body = JSON.stringify(event);
  const date = new Date();
  return new Request('https://example.test/clerk-webhook', {
    method: 'POST',
    headers: {
      'svix-id': 'msg_rotation_existing_delivery',
      'svix-timestamp': String(Math.floor(date.getTime() / 1000)),
      'svix-signature': new Webhook(secret).sign('msg_rotation_existing_delivery', date, body),
    },
    body: tamper ? `${body} ` : body,
  });
}

function testContext(result: unknown) {
  const runMutation = jest.fn<(...args: unknown[]) => Promise<unknown>>().mockResolvedValue(result);
  const runQuery = jest.fn<(...args: unknown[]) => Promise<unknown>>().mockResolvedValue(true);
  const runAction = jest.fn<(...args: unknown[]) => Promise<unknown>>();
  return {
    ctx: { runMutation, runQuery, runAction } as unknown as ActionCtx,
    runMutation,
    runQuery,
    runAction,
  };
}

const deletion = { type: 'user.deleted', data: { id: 'user_rotation_existing' } };

test.each([
  ['old signing key', oldSecret, false],
  ['changed signed body', newSecret, true],
] as const)('rejects %s before any business operation after cutover', async (_, secret, tamper) => {
  const { ctx, runMutation, runAction } = testContext({ kind: 'duplicate' });
  const response = await handler(ctx, signedRequest(deletion, secret, tamper));
  expect(response.status).toBe(400);
  expect(runMutation).not.toHaveBeenCalled();
  expect(runAction).not.toHaveBeenCalled();
});

test('preserves the existing deletion replay identity with a new valid signature', async () => {
  const { ctx, runMutation, runAction } = testContext({ kind: 'duplicate' });
  const response = await handler(ctx, signedRequest(deletion));
  expect(response.status).toBe(204);
  expect(runMutation).toHaveBeenCalledWith(
    expect.anything(),
    expect.objectContaining({
      clerkUserHash: await clerkUserFingerprint(deletion.data.id, oldSecret),
    }),
  );
  expect(runAction).not.toHaveBeenCalled();
});

test.each([
  { daily: '200', source: '100' },
  { daily: '1200', source: '600' },
])('signed webhook forwards $daily/$source limits without changing replay identities', async ({ daily, source }) => {
  process.env.TTOWN_EMAIL_DAILY_LIMIT = daily;
  process.env.TTOWN_EMAIL_SOURCE_TEMPLATE_DAILY_LIMIT = source;
  const { ctx, runMutation, runQuery, runAction } = testContext({
    kind: 'duplicate',
    status: 'sent',
  });
  const event = {
    type: 'email.created',
    object: 'event',
    event_attributes: { http_request: { client_ip: '203.0.113.20', user_agent: 'Rotation test' } },
    data: {
      id: 'ema_rotation_existing',
      object: 'email',
      slug: 'verification_code',
      from_email_name: 'T-Town',
      to_email_address: email,
      email_address_id: 'idn_rotation_test',
      subject: 'Test fixture',
      body: '<p>Fixture only</p>',
      delivered_by_clerk: false,
    },
  };
  const response = await handler(ctx, signedRequest(event));
  expect(response.status).toBe(204);
  expect(runQuery).toHaveBeenCalledWith(expect.anything(), { email });
  expect(runQuery.mock.invocationCallOrder[0]).toBeLessThan(
    runMutation.mock.invocationCallOrder[0],
  );
  expect(runMutation).toHaveBeenCalledWith(
    expect.anything(),
    expect.objectContaining({
      recipientHash: await recipientFingerprint(email, oldSecret),
      sourceHash: await sourceFingerprint('203.0.113.20', oldSecret),
      dailyLimit: Number(daily),
      recipientDailyLimit: 5,
      sourceTemplateDailyLimit: Number(source),
    }),
  );
  expect(runAction).not.toHaveBeenCalled();
});

test('an invitation still shares a recipient quota already used before signature rotation', async () => {
  const t = convexTest(schema, {
    './_generated/server.js': () => import('./_generated/server.js'),
  });
  const now = Date.now();
  const dateKey = new Date(now).toISOString().slice(0, 10);
  const recipientHash = await recipientFingerprint(email, oldSecret);
  await t.run(async (ctx) => {
    await ctx.db.insert('emailRecipientDailyQuotas', {
      recipientHash,
      dateKey,
      count: 5,
      createdAt: now,
      updatedAt: now,
    });
  });
  expect(await t.run((ctx) => reserveInviteEmailQuota(ctx, email, now))).toBe(false);
  await t.run(async (ctx) => {
    expect(await ctx.db.query('emailRecipientDailyQuotas').collect()).toHaveLength(1);
    expect(await ctx.db.query('emailGlobalDailyQuotas').collect()).toHaveLength(0);
  });
});

test('invalid dedicated fingerprint configuration fails closed without falling back', async () => {
  process.env.TTOWN_EMAIL_FINGERPRINT_SECRET = '';
  const error = jest.spyOn(console, 'error').mockImplementation(() => undefined);
  const { ctx, runMutation } = testContext({ kind: 'duplicate' });
  try {
    expect((await handler(ctx, signedRequest(deletion))).status).toBe(503);
    expect(runMutation).not.toHaveBeenCalled();
    expect(error).toHaveBeenCalledWith('[T-Town:clerk-webhook] invalid fingerprint configuration');
  } finally {
    error.mockRestore();
  }
});

test('an unconfigured dedicated key preserves the existing deployment behavior', async () => {
  delete process.env.TTOWN_EMAIL_FINGERPRINT_SECRET;
  const { ctx, runMutation } = testContext({ kind: 'duplicate' });
  expect((await handler(ctx, signedRequest(deletion))).status).toBe(204);
  expect(runMutation).toHaveBeenCalledWith(
    expect.anything(),
    expect.objectContaining({
      clerkUserHash: await clerkUserFingerprint(deletion.data.id, newSecret),
    }),
  );
});
