import { internal } from './_generated/api';
import { jest } from '@jest/globals';
import { makeFunctionReference } from 'convex/server';
import { convexTest, type TestConvex } from 'convex-test';
import { Webhook } from 'svix';
import schema from './schema';

const modules = {
  './schoolRegistry.ts': () => import('./schoolRegistry'),
  './_generated/server.js': () => import('./_generated/server.js'),
  './emailDelivery.ts': () => import('./emailDelivery'),
  './http.ts': () => import('./http'),
};

const isAuthEmailRecipientAllowedRef = makeFunctionReference<'query', { email: string }, boolean>(
  'emailDelivery:isAuthEmailRecipientAllowed',
);

const signingSecret = `whsec_${Buffer.from('ttown-waitlist-behavior-secret32').toString('base64')}`;
const envVars = [
  'CLERK_WEBHOOK_SIGNING_SECRET',
  'TTOWN_EMAIL_MODE',
  'TTOWN_EMAIL_DAILY_LIMIT',
  'TTOWN_EMAIL_RECIPIENT_DAILY_LIMIT',
  'TTOWN_EMAIL_FINGERPRINT_SECRET',
  'TTOWN_EMAIL_FINGERPRINT_SECRET_PREVIOUS',
  'TTOWN_WAITLIST_CANARY_EMAIL',
];
let savedEnv: (string | undefined)[];

beforeEach(() => {
  savedEnv = envVars.map((name) => process.env[name]);
  for (const name of envVars) delete process.env[name];
  Object.assign(process.env, {
    CLERK_WEBHOOK_SIGNING_SECRET: signingSecret,
    TTOWN_EMAIL_MODE: 'shadow',
    TTOWN_EMAIL_DAILY_LIMIT: '200',
    TTOWN_EMAIL_RECIPIENT_DAILY_LIMIT: '5',
  });
});

afterEach(() => {
  envVars.forEach((name, index) => {
    if (savedEnv[index] === undefined) delete process.env[name];
    else process.env[name] = savedEnv[index];
  });
});

function betaSettings(overrides: Record<string, unknown> = {}) {
  return {
    key: 'global',
    applicationsOpen: false,
    currentCohort: 'cohort-2026a',
    totalCapacity: 100,
    thuCapacity: 50,
    pkuCapacity: 50,
    inviteTtlDays: 7,
    privacyConsentVersion: 'v1',
    createdAt: 1,
    updatedAt: 1,
    ...overrides,
  };
}

function campusRequest(
  verifiedEmail: string,
  status: 'requested' | 'waitlisted' | 'withdrawn' | 'completed',
) {
  return {
    tokenIdentifier: `https://clerk.test|user_${status}`,
    verifiedEmail,
    verifiedEmailDomain: verifiedEmail.split('@')[1] ?? '',
    homeUniversityId: 'unknown',
    status,
    createdAt: 1,
    updatedAt: 1,
  };
}

function emailEvent(recipient: string, overrides: Record<string, unknown> = {}) {
  return {
    type: 'email.created',
    object: 'event',
    event_attributes: {
      http_request: { client_ip: '203.0.113.30', user_agent: 'Waitlist behavior test' },
    },
    data: {
      id: 'ema_waitlist_test',
      object: 'email',
      slug: 'verification_code',
      from_email_name: 'T-Town',
      to_email_address: recipient,
      email_address_id: 'idn_waitlist_test',
      subject: 'Verify your email',
      body: '<p>Your code is 424242</p>',
      delivered_by_clerk: true,
      ...overrides,
    },
  };
}

function signedInit(event: unknown, eventId: string, tamper = false): RequestInit {
  const body = JSON.stringify(event);
  const date = new Date();
  return {
    method: 'POST',
    headers: {
      'svix-id': eventId,
      'svix-timestamp': String(Math.floor(date.getTime() / 1000)),
      'svix-signature': new Webhook(signingSecret).sign(eventId, date, body),
    },
    body: tamper ? `${body} ` : body,
  };
}

async function emailState(t: TestConvex<typeof schema>) {
  return await t.run(async (ctx) => ({
    deliveries: await ctx.db.query('clerkEmailDeliveries').collect(),
    quotas: await ctx.db.query('emailGlobalDailyQuotas').collect(),
  }));
}

describe('isAuthEmailRecipientAllowed (internal eligibility query)', () => {
  test('valid THU recipients are always allowed, including when the waitlist is closed', async () => {
    const t = convexTest(schema, modules);
    await t.mutation(internal.schoolRegistry.importReviewedRegistry, {});
    await expect(
      t.query(isAuthEmailRecipientAllowedRef, { email: 'student@mails.tsinghua.edu.cn' }),
    ).resolves.toBe(true);
    await expect(
      t.query(isAuthEmailRecipientAllowedRef, { email: ' Student@Mails.Tsinghua.Edu.Cn ' }),
    ).resolves.toBe(true);
    await t.run((ctx) =>
      ctx.db.insert('campusBetaSettings', betaSettings({ waitlistOpen: false })),
    );
    await expect(
      t.query(isAuthEmailRecipientAllowedRef, { email: 'student@mails.tsinghua.edu.cn' }),
    ).resolves.toBe(true);
  });

  test('unknown non-THU recipients follow the waitlist flag, which defaults to false', async () => {
    const t = convexTest(schema, modules);
    await t.mutation(internal.schoolRegistry.importReviewedRegistry, {});
    await expect(
      t.query(isAuthEmailRecipientAllowedRef, { email: 'person@gmail.com' }),
    ).resolves.toBe(false);
    await expect(
      t.query(isAuthEmailRecipientAllowedRef, { email: 'student@unapproved.example.edu' }),
    ).resolves.toBe(false);

    await t.run((ctx) =>
      ctx.db.insert('campusBetaSettings', betaSettings({ waitlistOpen: false })),
    );
    await expect(
      t.query(isAuthEmailRecipientAllowedRef, { email: 'person@gmail.com' }),
    ).resolves.toBe(false);

    await t.run(async (ctx) => {
      const settings = await ctx.db
        .query('campusBetaSettings')
        .withIndex('byKey', (q) => q.eq('key', 'global'))
        .unique();
      await ctx.db.patch(settings!._id, { waitlistOpen: true });
    });
    await expect(
      t.query(isAuthEmailRecipientAllowedRef, { email: 'person@gmail.com' }),
    ).resolves.toBe(true);
    await expect(
      t.query(isAuthEmailRecipientAllowedRef, { email: 'student@unapproved.example.edu' }),
    ).resolves.toBe(true);
  });

  test('the canary address is allowed by exact normalized match only', async () => {
    process.env.TTOWN_WAITLIST_CANARY_EMAIL = ' Canary@Example.com ';
    const t = convexTest(schema, modules);
    await t.mutation(internal.schoolRegistry.importReviewedRegistry, {});
    await expect(
      t.query(isAuthEmailRecipientAllowedRef, { email: 'canary@example.com' }),
    ).resolves.toBe(true);
    await expect(
      t.query(isAuthEmailRecipientAllowedRef, { email: 'CANARY@example.com' }),
    ).resolves.toBe(true);
    await expect(
      t.query(isAuthEmailRecipientAllowedRef, { email: 'other@example.com' }),
    ).resolves.toBe(false);
    await expect(
      t.query(isAuthEmailRecipientAllowedRef, { email: 'canary@example.comx' }),
    ).resolves.toBe(false);
    await expect(
      t.query(isAuthEmailRecipientAllowedRef, { email: 'canary@example.com.evil.com' }),
    ).resolves.toBe(false);
  });

  test('an unset or blank canary never matches', async () => {
    process.env.TTOWN_WAITLIST_CANARY_EMAIL = '';
    const t = convexTest(schema, modules);
    await t.mutation(internal.schoolRegistry.importReviewedRegistry, {});
    await expect(
      t.query(isAuthEmailRecipientAllowedRef, { email: 'person@gmail.com' }),
    ).resolves.toBe(false);
  });

  test('existing campusRequests addresses stay allowed while closed, including withdrawn', async () => {
    const t = convexTest(schema, modules);
    await t.mutation(internal.schoolRegistry.importReviewedRegistry, {});
    await t.run(async (ctx) => {
      await ctx.db.insert('campusRequests', campusRequest('former@gmail.com', 'withdrawn'));
      await ctx.db.insert('campusRequests', campusRequest('waitlisted@gmail.com', 'waitlisted'));
    });
    await expect(
      t.query(isAuthEmailRecipientAllowedRef, { email: 'former@gmail.com' }),
    ).resolves.toBe(true);
    await expect(
      t.query(isAuthEmailRecipientAllowedRef, { email: 'waitlisted@gmail.com' }),
    ).resolves.toBe(true);
    await expect(
      t.query(isAuthEmailRecipientAllowedRef, { email: 'stranger@gmail.com' }),
    ).resolves.toBe(false);
  });

  test.each([
    'not-an-email',
    'person@gmail.com,attacker@example.com',
    'person@gmail.com attacker@example.com',
    '@example.com',
    'user@',
    'a@b@c.com',
    '',
  ])('malformed recipient %s is denied even with the waitlist open', async (email) => {
    const t = convexTest(schema, modules);
    await t.mutation(internal.schoolRegistry.importReviewedRegistry, {});
    await t.run((ctx) => ctx.db.insert('campusBetaSettings', betaSettings({ waitlistOpen: true })));
    await expect(t.query(isAuthEmailRecipientAllowedRef, { email })).resolves.toBe(false);
  });
});

describe('signed webhook waitlist eligibility gate', () => {
  test('rejects an unknown non-THU recipient before reserving while the waitlist is closed', async () => {
    const error = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      const t = convexTest(schema, modules);
    await t.mutation(internal.schoolRegistry.importReviewedRegistry, {});
      const response = await t.fetch(
        '/clerk-webhook',
        signedInit(emailEvent('person@gmail.com'), 'msg_closed_unknown'),
      );
      expect(response.status).toBe(400);
      expect(await response.text()).toBe('Unsupported email event.');
      const state = await emailState(t);
      expect(state.deliveries).toHaveLength(0);
      expect(state.quotas).toHaveLength(0);
      expect(error).toHaveBeenCalledWith('[T-Town:clerk-email] recipient_not_allowed');
      const logged = JSON.stringify(error.mock.calls);
      expect(logged).not.toContain('person@gmail.com');
      expect(logged).not.toContain('424242');
      expect(logged).not.toContain('203.0.113.30');
    } finally {
      error.mockRestore();
    }
  });

  test('a denied unknown recipient is indistinguishable from a malformed one', async () => {
    const error = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      const t = convexTest(schema, modules);
    await t.mutation(internal.schoolRegistry.importReviewedRegistry, {});
      const deniedUnknown = await t.fetch(
        '/clerk-webhook',
        signedInit(emailEvent('person@gmail.com'), 'msg_denied_unknown'),
      );
      const deniedMalformed = await t.fetch(
        '/clerk-webhook',
        signedInit(emailEvent('person@gmail.com,attacker@example.com'), 'msg_denied_malformed'),
      );
      expect(deniedUnknown.status).toBe(400);
      expect(deniedMalformed.status).toBe(400);
      expect(await deniedUnknown.text()).toBe(await deniedMalformed.text());
      const state = await emailState(t);
      expect(state.deliveries).toHaveLength(0);
      expect(state.quotas).toHaveLength(0);
    } finally {
      error.mockRestore();
    }
  });

  test('delivers to an unknown recipient while the waitlist is open and books the non-THU budget', async () => {
    const t = convexTest(schema, modules);
    await t.mutation(internal.schoolRegistry.importReviewedRegistry, {});
    await t.run((ctx) => ctx.db.insert('campusBetaSettings', betaSettings({ waitlistOpen: true })));
    const response = await t.fetch(
      '/clerk-webhook',
      signedInit(emailEvent('person@gmail.com'), 'msg_open_unknown'),
    );
    expect(response.status).toBe(204);
    const state = await emailState(t);
    expect(state.deliveries).toHaveLength(1);
    expect(state.deliveries[0].status).toBe('shadowed');
    expect(state.quotas[0]).toMatchObject({ count: 1, nonThuCount: 1 });
  });

  test('THU delivery is unchanged by the waitlist and does not consume the non-THU budget', async () => {
    const t = convexTest(schema, modules);
    await t.mutation(internal.schoolRegistry.importReviewedRegistry, {});
    const response = await t.fetch(
      '/clerk-webhook',
      signedInit(emailEvent('student@mails.tsinghua.edu.cn'), 'msg_thu_closed_waitlist'),
    );
    expect(response.status).toBe(204);
    const state = await emailState(t);
    expect(state.deliveries).toHaveLength(1);
    expect(state.deliveries[0].status).toBe('shadowed');
    expect(state.quotas[0]).toMatchObject({ count: 1 });
    expect(state.quotas[0].nonThuCount).toBeUndefined();
  });

  test('the exact canary address is served while the waitlist is closed', async () => {
    process.env.TTOWN_WAITLIST_CANARY_EMAIL = 'canary@example.com';
    const error = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      const t = convexTest(schema, modules);
    await t.mutation(internal.schoolRegistry.importReviewedRegistry, {});
      const allowed = await t.fetch(
        '/clerk-webhook',
        signedInit(emailEvent('canary@example.com'), 'msg_canary_allowed'),
      );
      expect(allowed.status).toBe(204);
      const denied = await t.fetch(
        '/clerk-webhook',
        signedInit(emailEvent('other@example.com'), 'msg_canary_denied'),
      );
      expect(denied.status).toBe(400);
      const state = await emailState(t);
      expect(state.deliveries).toHaveLength(1);
      expect(state.quotas[0]).toMatchObject({ count: 1, nonThuCount: 1 });
      expect(JSON.stringify(error.mock.calls)).not.toContain('other@example.com');
    } finally {
      error.mockRestore();
    }
  });

  test('a withdrawn waitlist requester still receives auth emails while closed', async () => {
    const t = convexTest(schema, modules);
    await t.mutation(internal.schoolRegistry.importReviewedRegistry, {});
    await t.run((ctx) =>
      ctx.db.insert('campusRequests', campusRequest('former@gmail.com', 'withdrawn')),
    );
    const response = await t.fetch(
      '/clerk-webhook',
      signedInit(emailEvent('former@gmail.com'), 'msg_withdrawn_allowed'),
    );
    expect(response.status).toBe(204);
    const state = await emailState(t);
    expect(state.deliveries).toHaveLength(1);
  });

  test('signature verification still runs before eligibility and reserve', async () => {
    const t = convexTest(schema, modules);
    await t.mutation(internal.schoolRegistry.importReviewedRegistry, {});
    await t.run((ctx) => ctx.db.insert('campusBetaSettings', betaSettings({ waitlistOpen: true })));
    const response = await t.fetch(
      '/clerk-webhook',
      signedInit(emailEvent('person@gmail.com'), 'msg_tampered_body', true),
    );
    expect(response.status).toBe(400);
    const state = await emailState(t);
    expect(state.deliveries).toHaveLength(0);
    expect(state.quotas).toHaveLength(0);
  });
});
