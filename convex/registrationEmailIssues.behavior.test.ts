import { convexTest } from 'convex-test';
import schema from './schema';
import { api, internal } from './_generated/api';

const modules = {
  './_generated/server.js': () => import('./_generated/server.js'),
  './registrationEmailIssues.ts': () => import('./registrationEmailIssues'),
};
const originalEnv = {
  TTOWN_ENV: process.env.TTOWN_ENV,
  TTOWN_ADMIN_EMAILS: process.env.TTOWN_ADMIN_EMAILS,
};
beforeEach(() => {
  process.env.TTOWN_ENV = 'development';
  process.env.TTOWN_ADMIN_EMAILS = 'admin@mails.tsinghua.edu.cn';
});
afterAll(() => {
  for (const [key, value] of Object.entries(originalEnv)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});
const input = {
  universityId: 'buaa',
  domain: 'missing.buaa.edu.cn',
  note: 'QA student mailbox',
  locale: 'zh',
  requestId: 'b1bb14a1-9abc-4123-9abc-012345678901',
};
const sourceHash = 'a'.repeat(64);
const identity = (email: string) => ({
  subject: email,
  email,
  emailVerified: true,
  tokenIdentifier: `https://qa.invalid|${email}`,
});

test('stores anonymous reports once across retries; receipt survives a lost response', async () => {
  const t = convexTest(schema, modules);
  const first = await t.mutation(internal.registrationEmailIssues.submitInternal, {
    input,
    sourceHash,
  });
  const second = await t.mutation(internal.registrationEmailIssues.submitInternal, {
    input,
    sourceHash,
  });
  expect(second).toEqual(first);
  const reports = await t.run((ctx) => ctx.db.query('registrationEmailIssues').collect());
  expect(reports).toHaveLength(1);
  expect(reports[0]).toMatchObject({
    universityId: 'buaa',
    domain: input.domain,
    status: 'pending',
  });
  expect(reports[0]).not.toHaveProperty('sourceHash');
  expect(reports[0]).not.toHaveProperty('email');
});

test('enforces server quotas and rolls back failed requests', async () => {
  const t = convexTest(schema, modules);
  for (let i = 0; i < 5; i++)
    await t.mutation(internal.registrationEmailIssues.submitInternal, {
      input: { ...input, requestId: `b1bb14a1-9abc-4123-9abc-01234567890${i}` },
      sourceHash,
    });
  await expect(
    t.mutation(internal.registrationEmailIssues.submitInternal, {
      input: { ...input, requestId: 'b1bb14a1-9abc-4123-9abc-012345678909' },
      sourceHash,
    }),
  ).rejects.toThrow('rate_limited');
  const reports = await t.run((ctx) => ctx.db.query('registrationEmailIssues').collect());
  expect(reports).toHaveLength(5);
});

test('requires admin identity for listing and review; confirmation changes only review state', async () => {
  const t = convexTest(schema, modules);
  const { receiptId } = await t.mutation(internal.registrationEmailIssues.submitInternal, {
    input,
    sourceHash,
  });
  const args = { paginationOpts: { cursor: null, numItems: 25 } };
  await expect(t.query(api.registrationEmailIssues.list, args)).rejects.toThrow();
  const student = t.withIdentity(identity('student@mails.tsinghua.edu.cn'));
  await expect(student.query(api.registrationEmailIssues.list, args)).rejects.toThrow('Admin');
  await expect(
    student.mutation(api.registrationEmailIssues.review, {
      reportId: receiptId,
      status: 'confirmed',
    }),
  ).rejects.toThrow('Admin');
  const admin = t.withIdentity(identity('admin@mails.tsinghua.edu.cn'));
  expect((await admin.query(api.registrationEmailIssues.list, args)).page).toHaveLength(1);
  await admin.mutation(api.registrationEmailIssues.review, {
    reportId: receiptId,
    status: 'confirmed',
  });
  expect(
    (await admin.query(api.registrationEmailIssues.list, { ...args, status: 'pending' })).page,
  ).toHaveLength(0);
  expect(
    (await admin.query(api.registrationEmailIssues.list, { ...args, status: 'confirmed' })).page[0],
  ).toMatchObject({ status: 'confirmed', domain: input.domain });
  expect(await t.run((ctx) => ctx.db.query('campusBetaInvites').collect())).toHaveLength(0);
});

test('invalid reports create no data; cleanup deletes expired protection, retaining reports', async () => {
  const t = convexTest(schema, modules);
  await expect(
    t.mutation(internal.registrationEmailIssues.submitInternal, {
      input: { ...input, domain: 'student@example.com' },
      sourceHash,
    }),
  ).rejects.toThrow('invalid_report');
  await t.mutation(internal.registrationEmailIssues.submitInternal, { input, sourceHash });
  await t.run(async (ctx) => {
    for (const table of [
      'registrationEmailIssueReceipts',
      'registrationEmailIssueLimits',
    ] as const) {
      for (const row of await ctx.db.query(table).collect())
        await ctx.db.patch(row._id, { expiresAt: 0 });
    }
  });
  await t.mutation(internal.registrationEmailIssues.cleanup, {});
  const state = await t.run(async (ctx) => ({
    reports: await ctx.db.query('registrationEmailIssues').collect(),
    receipts: await ctx.db.query('registrationEmailIssueReceipts').collect(),
    limits: await ctx.db.query('registrationEmailIssueLimits').collect(),
  }));
  expect(state.reports).toHaveLength(1);
  expect(state.receipts).toHaveLength(0);
  expect(state.limits).toHaveLength(0);
});

test('global storage cap cannot be bypassed by changing source hashes', async () => {
  const t = convexTest(schema, modules);
  const day = Math.floor(Date.now() / (24 * 60 * 60 * 1000));
  await t.run((ctx) => ctx.db.insert('registrationEmailIssueLimits', { key: `global:${day}`, count: 200, expiresAt: Date.now() + 86400000 }));
  await expect(t.mutation(internal.registrationEmailIssues.submitInternal, { input, sourceHash: 'b'.repeat(64) })).rejects.toThrow('rate_limited');
  const state = await t.run(async (ctx) => ({ reports: await ctx.db.query('registrationEmailIssues').collect(), limits: await ctx.db.query('registrationEmailIssueLimits').collect() }));
  expect(state.reports).toHaveLength(0);
  expect(state.limits).toHaveLength(1);
});
