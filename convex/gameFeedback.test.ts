import { convexTest } from 'convex-test';
import { jest } from '@jest/globals';
import sharp from 'sharp';
import schema from './schema';
import { api, internal } from './_generated/api';
import { deleteFeedbackBatch } from './gameFeedback';
import { normalizeFeedbackImage } from './gameFeedbackArtwork';
const modules = {
  './_generated/server.js': () => import('./_generated/server.js'),
  './schoolRegistry.ts': () => import('./schoolRegistry'),
  './gameFeedback.ts': () => import('./gameFeedback'),
  './gameFeedbackArtwork.ts': () => import('./gameFeedbackArtwork'),
};
const original = { ...process.env };
beforeEach(() => {
  process.env.TTOWN_ENV = 'development';
  process.env.TTOWN_ALLOW_SIMULATED_IDENTITY = 'false';
  process.env.TTOWN_ADMIN_EMAILS = 'admin@mails.tsinghua.edu.cn';
});
afterEach(() => {
  jest.restoreAllMocks();
  for (const key of ['TTOWN_ENV', 'TTOWN_ALLOW_SIMULATED_IDENTITY', 'TTOWN_ADMIN_EMAILS']) {
    if (original[key] === undefined) delete process.env[key];
    else process.env[key] = original[key];
  }
});
async function setup() {
  const t = convexTest(schema, modules);
  const user = t.withIdentity({
    tokenIdentifier: 'feedback|student',
    subject: 'student',
    email: 'student@mails.tsinghua.edu.cn',
    emailVerified: true,
  });
  const other = t.withIdentity({
    tokenIdentifier: 'feedback|other',
    subject: 'other',
    email: 'other@mails.tsinghua.edu.cn',
    emailVerified: true,
  });
  const admin = t.withIdentity({
    tokenIdentifier: 'feedback|admin',
    subject: 'admin',
    email: 'admin@mails.tsinghua.edu.cn',
    emailVerified: true,
  });
  await t.run(async (ctx) => {
    for (const name of ['student', 'other']) {
      await ctx.db.insert('accountAdmissions', {
        tokenIdentifier: `feedback|${name}`, townId: 'ttown',
        verifiedEmail: `${name}@mails.tsinghua.edu.cn`,
        verifiedEmailDomain: 'mails.tsinghua.edu.cn', homeUniversityId: 'thu_town',
        approvedDomainRevision: 1, admittedAt: Date.now(), status: 'active',
        source: 'registration', updatedAt: Date.now(),
      });
    }
    for (const token of ['feedback|student', 'feedback|other'])
      await ctx.db.insert('studentProfiles', {
        tokenIdentifier: token,
        universityId: 'thu_town',
        nickname: 'Tester',
        avatar: 'f1',
        entryYear: 2026,
        studentStage: 'undergraduate',
        schoolOrDepartment: 'Science',
        residentialCollege: '',
        disciplineFaction: 'science',
        createdAt: Date.now(),
        updatedAt: Date.now(),
      });
  });
  const input = {
    requestId: 'feedback_request_001',
    kind: 'bug' as const,
    description: 'Cannot open the pet journal.',
    diagnostics: {
      release: 'b2779b86',
      screen: 'quest_journal',
      locale: 'en' as const,
      device: 'desktop' as const,
      quest: 'companion',
    },
  };
  const image = await sharp({
    create: { width: 12, height: 12, channels: 4, background: '#ffc56a' },
  })
    .png()
    .toBuffer();
  const upload = async (client = user, requestId = input.requestId) =>
    client.action(api.gameFeedbackArtwork.upload, {
      requestId,
      bytes: new Uint8Array(image).buffer,
    });
  const list = () =>
    admin.query(api.gameFeedback.list, { paginationOpts: { numItems: 20, cursor: null } });
  return { t, user, other, admin, input, image, upload, list };
}
test('a real report is private, starts pending, and has no wallet or quest side effects', async () => {
  const { t, user, other, input, list } = await setup();
  const receipt = await user.mutation(api.gameFeedback.submit, input);
  expect((await list()).page[0]).toMatchObject({
    _id: receipt.reportId,
    status: 'pending',
    hasScreenshot: false,
    revision: 0,
  });
  await expect(
    other.query(api.gameFeedback.list, { paginationOpts: { numItems: 20, cursor: null } }),
  ).rejects.toThrow('Admin');
  expect(await t.run((ctx) => ctx.db.query('petOwners').collect())).toHaveLength(0);
  expect(await t.run((ctx) => ctx.db.query('goldieQuestProgress').collect())).toHaveLength(0);
});
test('anonymous and unverified users cannot submit or upload', async () => {
  const { t, input, image } = await setup();
  await expect(t.mutation(api.gameFeedback.submit, input)).rejects.toThrow('Sign in');
  await expect(
    t.action(api.gameFeedbackArtwork.upload, {
      requestId: input.requestId,
      bytes: new Uint8Array(image).buffer,
    }),
  ).rejects.toThrow('Sign in');
  const unverified = t.withIdentity({
    tokenIdentifier: 'unverified',
    email: 'student@mails.tsinghua.edu.cn',
    emailVerified: false,
  });
  await expect(unverified.mutation(api.gameFeedback.submit, input)).rejects.toThrow('Sign in');
});
test('retries and concurrent identical submits return one durable report', async () => {
  const { t, user, input } = await setup();
  const receipts = await Promise.all([
    user.mutation(api.gameFeedback.submit, input),
    user.mutation(api.gameFeedback.submit, input),
  ]);
  expect(receipts[0]).toEqual(receipts[1]);
  expect(await user.mutation(api.gameFeedback.submit, input)).toEqual(receipts[0]);
  expect(await t.run((ctx) => ctx.db.query('gameFeedback').collect())).toHaveLength(1);
  expect(await t.run((ctx) => ctx.db.query('gameFeedbackLimits').first())).toMatchObject({
    reports: 1,
  });
});
test('request IDs are isolated by account', async () => {
  const { user, other, input } = await setup();
  expect((await user.mutation(api.gameFeedback.submit, input)).reportId).not.toEqual(
    (await other.mutation(api.gameFeedback.submit, input)).reportId,
  );
});
test('five-per-day cap is transactional; receipt replay still works and next day resets', async () => {
  const { user, input } = await setup();
  const clock = jest.spyOn(Date, 'now').mockReturnValue(1790600000000);
  const first = await user.mutation(api.gameFeedback.submit, input);
  for (let i = 2; i <= 5; i++)
    await user.mutation(api.gameFeedback.submit, {
      ...input,
      requestId: `feedback_request_00${i}`,
    });
  await expect(
    user.mutation(api.gameFeedback.submit, { ...input, requestId: 'feedback_request_006' }),
  ).rejects.toThrow('rate_limited');
  expect(await user.mutation(api.gameFeedback.submit, input)).toEqual(first);
  clock.mockReturnValue(1790600000000 + 86400000);
  await user.mutation(api.gameFeedback.submit, { ...input, requestId: 'feedback_request_006' });
});
test.each([
  { description: '   ' },
  { description: 'x'.repeat(2001) },
  { requestId: 'short' },
  {
    diagnostics: {
      release: 'x',
      screen: '/page?token=private',
      locale: 'en' as const,
      device: 'desktop' as const,
    },
  },
])('invalid report input does not create records (%j)', async (override) => {
  const { t, user, input } = await setup();
  await expect(user.mutation(api.gameFeedback.submit, { ...input, ...override })).rejects.toThrow();
  expect(await t.run((ctx) => ctx.db.query('gameFeedback').collect())).toHaveLength(0);
});
test('screenshots are normalized, bound to owner, and retrievable only by an administrator', async () => {
  const { t, user, other, admin, input, upload } = await setup();
  const screenshotId = await upload();
  expect(await upload()).toBe(screenshotId);
  await expect(other.mutation(api.gameFeedback.submit, { ...input, screenshotId })).rejects.toThrow(
    'invalid_attachment',
  );
  const receipt = await user.mutation(api.gameFeedback.submit, { ...input, screenshotId });
  await expect(user.action(api.gameFeedbackArtwork.read, receipt)).rejects.toThrow('Admin');
  const bytes = await admin.action(api.gameFeedbackArtwork.read, receipt);
  expect((await sharp(new Uint8Array(bytes)).metadata()).format).toBe('png');
  const row = await t.run((ctx) => ctx.db.get(screenshotId));
  expect(row).toMatchObject({ reportId: receipt.reportId });
  expect(await t.run((ctx) => ctx.db.system.query('_storage').collect())).toHaveLength(1);
});
test('concurrent upload registrations retain one stored image', async () => {
  const { t, user, input } = await setup();
  const [a, b] = await Promise.all([
    user.mutation(internal.gameFeedback.beginUpload, { requestId: input.requestId }),
    user.mutation(internal.gameFeedback.beginUpload, { requestId: input.requestId }),
  ]);
  expect(a._id).toBe(b._id);
  // convex-test cannot concurrently store Blobs in Node actions. Exercise its
  // transactional registration race here; the real local backend tests the actions.
  const one = await t.run((ctx) => ctx.storage.store(new Blob(['one'], { type: 'image/png' })));
  const two = await t.run((ctx) => ctx.storage.store(new Blob(['two'], { type: 'image/png' })));
  const result = await Promise.all([
    user.mutation(internal.gameFeedback.finishUpload, { uploadId: a._id, storageId: one }),
    user.mutation(internal.gameFeedback.finishUpload, { uploadId: b._id, storageId: two }),
  ]);
  expect(result[0]).toBe(result[1]);
  expect(await t.run((ctx) => ctx.db.query('gameFeedbackUploads').collect())).toHaveLength(1);
  expect(await t.run((ctx) => ctx.db.system.query('_storage').collect())).toHaveLength(1);
});
test('an attachment cannot be reused on a second report, and failure rolls back its quota', async () => {
  const { t, user, input, upload } = await setup();
  const screenshotId = await upload();
  await user.mutation(api.gameFeedback.submit, { ...input, screenshotId });
  await expect(
    user.mutation(api.gameFeedback.submit, {
      ...input,
      screenshotId,
      requestId: 'feedback_second_report',
    }),
  ).rejects.toThrow('invalid_attachment');
  expect(await t.run((ctx) => ctx.db.query('gameFeedbackLimits').first())).toMatchObject({
    reports: 1,
  });
});
test('invalid, oversized and SVG screenshots are rejected', async () => {
  for (const bytes of [
    new Uint8Array([1, 2, 3]),
    new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"/>'),
    new Uint8Array(2 * 1024 * 1024 + 1),
  ])
    await expect(normalizeFeedbackImage(bytes)).rejects.toThrow('invalid_image');
});
test('unused uploads expire; linked screenshots survive cleanup', async () => {
  const { t, user, input, upload } = await setup();
  const unused = await upload(user, 'feedback_unused_001'),
    used = await upload();
  await user.mutation(api.gameFeedback.submit, { ...input, screenshotId: used });
  await t.run((ctx) => ctx.db.patch(unused, { expiresAt: 0 }));
  await t.mutation(internal.gameFeedback.cleanup, {});
  expect(await t.run((ctx) => ctx.db.get(unused))).toBeNull();
  expect(await t.run((ctx) => ctx.db.get(used))).not.toBeNull();
  expect(await t.run((ctx) => ctx.db.system.query('_storage').collect())).toHaveLength(1);
});
test('expired or incomplete upload references cannot be attached', async () => {
  const { t, user, input } = await setup();
  const row = await user.mutation(internal.gameFeedback.beginUpload, {
    requestId: input.requestId,
  });
  await expect(
    user.mutation(api.gameFeedback.submit, { ...input, screenshotId: row._id }),
  ).rejects.toThrow('invalid_attachment');
  await t.run((ctx) => ctx.db.patch(row._id, { expiresAt: 0 }));
  await expect(
    user.mutation(internal.gameFeedback.finishUpload, {
      uploadId: row._id,
      storageId: await t.run((ctx) => ctx.storage.store(new Blob(['x'], { type: 'image/png' }))),
    }),
  ).rejects.toThrow('upload_expired');
});
test('replacing an expired upload removes its old image before hourly cleanup', async () => {
  const { t, user, input, upload } = await setup();
  const oldId = await upload();
  const old = await t.run((ctx) => ctx.db.get(oldId));
  await t.run((ctx) => ctx.db.patch(oldId, { expiresAt: 0 }));
  const replacement = await upload(user, input.requestId);
  expect(replacement).not.toBe(oldId);
  expect(await t.run((ctx) => ctx.db.get(oldId))).toBeNull();
  expect(await t.run(async (ctx) => Boolean(await ctx.storage.get(old!.storageId!)))).toBe(false);
  expect(await t.run((ctx) => ctx.db.system.query('_storage').collect())).toHaveLength(1);
});
test('admin review saves status, private notes and audit; stale reviews cannot overwrite', async () => {
  const { t, user, admin, input, list } = await setup();
  const { reportId } = await user.mutation(api.gameFeedback.submit, input);
  await admin.mutation(api.gameFeedback.review, {
    reportId,
    status: 'in_progress',
    note: 'Checking this.',
    expectedRevision: 0,
  });
  await expect(
    admin.mutation(api.gameFeedback.review, {
      reportId,
      status: 'closed',
      note: 'Stale tab',
      expectedRevision: 0,
    }),
  ).rejects.toThrow('review_conflict');
  expect((await list()).page[0]).toMatchObject({
    status: 'in_progress',
    adminNote: 'Checking this.',
    revision: 1,
  });
  expect(await t.run((ctx) => ctx.db.query('campusAdminAuditLogs').collect())).toHaveLength(1);
  await expect(
    user.mutation(api.gameFeedback.review, {
      reportId,
      status: 'closed',
      note: '',
      expectedRevision: 1,
    }),
  ).rejects.toThrow('Admin');
});
test('filters and campus scope apply to list, review and screenshot access', async () => {
  const { t, user, admin, input, upload } = await setup();
  const screenshotId = await upload();
  const { reportId } = await user.mutation(api.gameFeedback.submit, { ...input, screenshotId });
  await user.mutation(api.gameFeedback.submit, {
    ...input,
    kind: 'suggestion',
    requestId: 'feedback_suggestion_001',
  });
  expect(
    (
      await admin.query(api.gameFeedback.list, {
        kind: 'bug',
        status: 'pending',
        paginationOpts: { numItems: 20, cursor: null },
      })
    ).page,
  ).toHaveLength(1);
  await t.run((ctx) => ctx.db.patch(reportId, { universityId: 'pku_town' }));
  await expect(
    admin.mutation(api.gameFeedback.review, {
      reportId,
      status: 'closed',
      note: '',
      expectedRevision: 0,
    }),
  ).rejects.toThrow('report_unavailable');
  await expect(admin.action(api.gameFeedbackArtwork.read, { reportId })).rejects.toThrow(
    'report_unavailable',
  );
});
test('account deletion clears reports, screenshots and limits, and blocks racing writes', async () => {
  const { t, user, input, upload } = await setup();
  const screenshotId = await upload();
  await user.mutation(api.gameFeedback.submit, { ...input, screenshotId });
  await t.run(async (ctx) => {
    await ctx.db.insert('campusAccountDeletionJobs', {
      clerkUserId: 'student',
      tokenIdentifier: 'feedback|student',
      email: 'student@mails.tsinghua.edu.cn',
      universityId: 'thu_town',
      nicknameSnapshot: 'Tester',
      status: 'processing',
      phase: 'coreIdentity',
      playerIds: [],
      retryCount: 0,
      requestedAt: Date.now(),
      updatedAt: Date.now(),
    });
  });
  await expect(
    user.mutation(api.gameFeedback.submit, { ...input, requestId: 'feedback_racing_001' }),
  ).rejects.toThrow('revoked');
  for (let i = 0; i < 5; i++) await t.run((ctx) => deleteFeedbackBatch(ctx, 'feedback|student'));
  expect(await t.run((ctx) => ctx.db.query('gameFeedback').collect())).toHaveLength(0);
  expect(await t.run((ctx) => ctx.db.query('gameFeedbackUploads').collect())).toHaveLength(0);
  expect(await t.run((ctx) => ctx.db.system.query('_storage').collect())).toHaveLength(0);
  expect(await t.run((ctx) => ctx.db.query('gameFeedbackLimits').collect())).toHaveLength(0);
});

test('replaying a successful upload registration does not delete the retained image', async () => {
  const { t, user, input, upload } = await setup();
  const uploadId = await upload();
  const row = await t.run((ctx) => ctx.db.get(uploadId));
  expect(row?.storageId).toBeDefined();
  await user.mutation(internal.gameFeedback.finishUpload, { uploadId, storageId: row!.storageId! });
  expect(await t.run(async (ctx) => Boolean(await ctx.storage.get(row!.storageId!)))).toBe(true);
  await user.mutation(api.gameFeedback.submit, { ...input, screenshotId: uploadId });
});
