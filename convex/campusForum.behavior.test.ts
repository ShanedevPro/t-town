import { anonymizeForumBatch } from './campus/forumDeletion';
import { jest } from '@jest/globals';
import { convexTest } from 'convex-test';
import schema from './schema';
import { api, internal } from './_generated/api';
import type { Id } from './_generated/dataModel';

const modules = {
  './_generated/server.js': () => import('./_generated/server.js'),
  './campusForum.ts': () => import('./campusForum'),
  './campus.ts': () => import('./campus'),
  './campusDiscussion.ts': () => import('./campusDiscussion'),
  './campusProposalDrafts.ts': () => import('./campusProposalDrafts'),
  './campusNpcChats.ts': () => import('./campusNpcChats'),
  './campusAccountDeletion.ts': () => import('./campusAccountDeletion'),
  './campusAdmin.ts': () => import('./campusAdmin'),
};
const issuer = 'https://moderation-test.invalid';
const adminEmail = 'moderator@mails.tsinghua.edu.cn';
const environment = {
  TTOWN_ENV: 'preview',
  TTOWN_ADMIN_EMAILS: adminEmail,
  CLERK_JWT_ISSUER_DOMAIN: issuer,
  CLERK_WEBHOOK_SIGNING_SECRET: 'test-only-webhook',
  TTOWN_BETA_APPLICATION_ORIGINS: 'https://moderation-test.invalid',
  TTOWN_BETA_RATE_LIMIT_SALT: 'test-only-salt-not-a-secret-123456789',
  LLM_API_URL: 'https://provider.invalid',
  LLM_API_KEY: 'test-only-provider',
  LLM_MODEL: 'test',
  LLM_FAST_MODEL: 'test',
  LLM_COMPLEX_MODEL: 'test',
  LLM_EMBEDDING_MODEL: 'test',
  TTOWN_EMAIL_MODE: 'shadow',
  TTOWN_EMAIL_DAILY_LIMIT: '200',
  TTOWN_EMAIL_RECIPIENT_DAILY_LIMIT: '5',
  TTOWN_ALLOW_SIMULATED_IDENTITY: 'false',
  TTOWN_ALLOW_ANONYMOUS_IDENTITY: 'false',
};
const environmentKeys = [
  ...Object.keys(environment),
  'TTOWN_SIMULATED_USER_TOKEN_IDENTIFIER',
  'TTOWN_SIMULATED_ADMIN_TOKEN_IDENTIFIER',
];
const previous = Object.fromEntries(environmentKeys.map((key) => [key, process.env[key]]));
beforeEach(() => {
  Object.assign(process.env, environment);
  delete process.env.TTOWN_SIMULATED_USER_TOKEN_IDENTIFIER;
  delete process.env.TTOWN_SIMULATED_ADMIN_TOKEN_IDENTIFIER;
  jest.useFakeTimers().setSystemTime(new Date('2026-09-07T12:00:00Z'));
});
afterEach(() => jest.useRealTimers());
afterAll(() => {
  for (const [key, value] of Object.entries(previous)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

const makeTest = () => convexTest(schema, modules);
type Test = ReturnType<typeof makeTest>;
const identity = (id: string, email = `${id}@mails.tsinghua.edu.cn`) => ({
  subject: id,
  tokenIdentifier: `${issuer}|${id}`,
  email,
  emailVerified: true,
});
async function ordinaryUser(t: Test, id: string) {
  const actor = identity(id);
  await t.run(async (ctx) => {
    const now = Date.now();
    await ctx.db.insert('studentProfiles', {
      tokenIdentifier: actor.tokenIdentifier,
      universityId: 'thu_town',
      townId: 'ttown',
      homeUniversityId: 'thu_town',
      verifiedEmail: actor.email,
      verifiedEmailDomain: 'mails.tsinghua.edu.cn',
      campusId: 'thu_town',
      stage: 'undergraduate',
      nickname: id,
      avatar: 'f1',
      entryYear: 2026,
      studentStage: 'undergraduate',
      schoolOrDepartment: 'test',
      residentialCollege: 'test',
      disciplineFaction: 'test',
      createdAt: now,
      updatedAt: now,
    });
    await ctx.db.insert('campusBetaInvites', {
      email: actor.email,
      universityId: 'thu_town',
      status: 'used',
      tokenIdentifier: actor.tokenIdentifier,
      invitedBy: 'test-admin',
      createdAt: now,
      updatedAt: now,
    });
    await ctx.db.insert('accountAdmissions', {
      tokenIdentifier: actor.tokenIdentifier, townId: 'ttown', verifiedEmail: actor.email,
      verifiedEmailDomain: 'mails.tsinghua.edu.cn', homeUniversityId: 'thu_town',
      approvedDomainRevision: 1, admittedAt: now, status: 'active', source: 'registration', updatedAt: now,
    });
  });
  return t.withIdentity(actor);
}

const page = { numItems: 20, cursor: null };
const create = (u: Awaited<ReturnType<typeof ordinaryUser>>, requestId = 'post') =>
  u.mutation(api.campusForum.createPost, {
    title: 'Campus lunch',
    text: 'Where do you eat?',
    requestId,
  });
const replies = (u: Awaited<ReturnType<typeof ordinaryUser>>, postId: Id<'forumPosts'>) =>
  u.query(api.campusForum.listReplies, { postId, paginationOpts: page });

test('creates once under concurrent retries, scopes public projections and paginates', async () => {
  const t = makeTest(),
    a = await ordinaryUser(t, 'a');
  const ids = await Promise.all([create(a), create(a)]);
  expect(ids[0]).toBe(ids[1]);
  const post = await a.query(api.campusForum.getPost, { postId: ids[0] });
  expect(post).toMatchObject({ nickname: 'a', isMine: true, replyCount: 0 });
  expect(post).not.toHaveProperty('authorToken');
  expect(post).not.toHaveProperty('requestId');
  jest.advanceTimersByTime(30001);
  await create(a, 'post-2');
  const first = await a.query(api.campusForum.listPosts, {
    paginationOpts: { numItems: 1, cursor: null },
  });
  expect(first.page).toHaveLength(1);
  expect(first.isDone).toBe(false);
  const next = await a.query(api.campusForum.listPosts, {
    paginationOpts: { numItems: 1, cursor: first.continueCursor },
  });
  expect(next.page[0]._id).not.toBe(first.page[0]._id);
});
test('author identity cannot be forged and unverified, waitlisted or profileless users cannot enter', async () => {
  const t = makeTest(),
    a = await ordinaryUser(t, 'a'),
    b = await ordinaryUser(t, 'b');
  const p = await a.mutation(api.campusForum.createPost, {
    title: 'Hello',
    text: 'World',
    requestId: 'forged',
    tokenIdentifier: identity('b').tokenIdentifier,
    simulatedEmail: identity('b').email,
  });
  expect((await a.query(api.campusForum.getPost, { postId: p }))?.nickname).toBe('a');
  await expect(
    b.mutation(api.campusForum.editContent, { postId: p, title: 'No', text: 'No' }),
  ).rejects.toThrow();
  await expect(b.mutation(api.campusForum.deleteContent, { postId: p })).rejects.toThrow();
  for (const email of ['new@mails.tsinghua.edu.cn', 'waiting@pku.edu.cn', 'personal@gmail.com'])
    await expect(
      t
        .withIdentity(identity('new', email))
        .query(api.campusForum.listPosts, { paginationOpts: page }),
    ).rejects.toThrow();
  await expect(
    t
      .withIdentity({ ...identity('a'), emailVerified: false })
      .query(api.campusForum.listPosts, { paginationOpts: page }),
  ).rejects.toThrow();
  await expect(t.query(api.campusForum.listPosts, { paginationOpts: page })).rejects.toThrow();
  const foreign = await t.run((ctx) =>
    ctx.db.insert('forumPosts', {
      universityId: 'outside_town',
      authorToken: 'foreign',
      nickname: 'Other',
      avatar: 'f1',
      title: 'Foreign',
      text: 'Private campus',
      replyCount: 0,
      requestId: 'foreign',
      createdAt: Date.now(),
      updatedAt: Date.now(),
      edited: false,
      visibility: 'visible',
    }),
  );
  expect(await a.query(api.campusForum.getPost, { postId: foreign })).toBeNull();
  await expect(
    a.mutation(api.campusForum.addReply, { postId: foreign, text: 'No', requestId: 'cross' }),
  ).rejects.toThrow();
});
test('limits count deleted posts, validate text, and do not charge retries', async () => {
  const t = makeTest(),
    a = await ordinaryUser(t, 'a');
  const id = await create(a);
  await expect(create(a, 'fast')).rejects.toThrow('FORUM_COOLDOWN');
  await expect(
    a.mutation(api.campusForum.createPost, {
      title: 'x'.repeat(81),
      text: 'ok',
      requestId: 'long',
    }),
  ).rejects.toThrow('FORUM_LENGTH');
  await expect(
    a.mutation(api.campusForum.createPost, { title: 'ok', text: ' ', requestId: 'empty' }),
  ).rejects.toThrow('FORUM_LENGTH');
  await a.mutation(api.campusForum.deleteContent, { postId: id });
  for (let i = 1; i < 5; i++) {
    jest.advanceTimersByTime(30001);
    await create(a, `post-${i}`);
  }
  jest.advanceTimersByTime(30001);
  await expect(create(a, 'over')).rejects.toThrow('FORUM_DAILY_LIMIT');
  expect(await create(a)).toBe(id);
  jest.advanceTimersByTime(86400001);
  await create(a, 'next-day');
});
test('concurrent replies keep counts correct; notices belong to recipients and become read', async () => {
  const t = makeTest(),
    a = await ordinaryUser(t, 'a'),
    b = await ordinaryUser(t, 'b'),
    c = await ordinaryUser(t, 'c');
  const p = await create(a);
  const send = (u: typeof a, id: string) =>
    u.mutation(api.campusForum.addReply, { postId: p, text: id, requestId: id });
  const [r1, r2] = await Promise.all([send(b, 'one'), send(c, 'two')]);
  expect((await a.query(api.campusForum.getPost, { postId: p }))?.replyCount).toBe(2);
  expect(await send(b, 'one')).toBe(r1);
  expect(await a.query(api.campusForum.unreadCount, {})).toBe(2);
  await b.mutation(api.campusForum.markRead, { replyIds: [r1, r2] });
  expect(await a.query(api.campusForum.unreadCount, {})).toBe(2);
  await a.mutation(api.campusForum.markRead, { replyIds: [r1] });
  expect(await a.query(api.campusForum.unreadCount, {})).toBe(1);
  jest.advanceTimersByTime(3001);
  const nested = await a.mutation(api.campusForum.addReply, {
    postId: p,
    replyToId: r1,
    text: 'Thanks',
    requestId: 'response',
  });
  expect(await b.query(api.campusForum.unreadCount, {})).toBe(1);
  await b.mutation(api.campusForum.deleteContent, { postId: p, replyId: r1 });
  const rows = await replies(a, p);
  expect(rows.page.find((r) => r._id === r1)).toMatchObject({ text: '', visibility: 'deleted' });
  expect(rows.page.find((r) => r._id === nested)?.replyToNickname).toBe('b');
  jest.advanceTimersByTime(3001);
  await expect(
    c.mutation(api.campusForum.addReply, {
      postId: p,
      replyToId: r1,
      text: 'No',
      requestId: 'gone',
    }),
  ).rejects.toThrow('FORUM_UNAVAILABLE');
  expect((await a.query(api.campusForum.getPost, { postId: p }))?.replyCount).toBe(2);
});
test('rejects cross-thread replies and caps reply rate and count', async () => {
  const t = makeTest(),
    a = await ordinaryUser(t, 'a'),
    b = await ordinaryUser(t, 'b');
  const p = await create(a),
    p2 = await create(b);
  const r = await a.mutation(api.campusForum.addReply, {
    postId: p,
    text: 'First',
    requestId: 'r',
  });
  await expect(
    b.mutation(api.campusForum.addReply, {
      postId: p2,
      replyToId: r,
      text: 'No',
      requestId: 'cross',
    }),
  ).rejects.toThrow();
  await expect(
    a.mutation(api.campusForum.addReply, { postId: p, text: 'Fast', requestId: 'fast' }),
  ).rejects.toThrow('FORUM_COOLDOWN');
  await expect(
    a.mutation(api.campusForum.addReply, { postId: p, text: 'x'.repeat(601), requestId: 'long' }),
  ).rejects.toThrow('FORUM_LENGTH');
  for (let i = 1; i < 60; i++) {
    jest.advanceTimersByTime(3001);
    await a.mutation(api.campusForum.addReply, { postId: p, text: 'reply', requestId: `r-${i}` });
  }
  jest.advanceTimersByTime(3001);
  await expect(
    a.mutation(api.campusForum.addReply, { postId: p, text: 'over', requestId: 'over' }),
  ).rejects.toThrow('FORUM_DAILY_LIMIT');
  expect(await a.query(api.campusForum.unreadCount, {})).toBe(0);
});
test('edit cooldown, hidden-content filtering, report deduplication and admin audit work', async () => {
  const t = makeTest(),
    a = await ordinaryUser(t, 'a'),
    b = await ordinaryUser(t, 'b'),
    admin = t.withIdentity(identity('admin', adminEmail));
  const p = await create(a);
  await expect(
    a.mutation(api.campusForum.editContent, { postId: p, title: 'Edited', text: 'Changed' }),
  ).rejects.toThrow('FORUM_COOLDOWN');
  jest.advanceTimersByTime(3001);
  await a.mutation(api.campusForum.editContent, { postId: p, title: 'Edited', text: 'Changed' });
  expect(await a.query(api.campusForum.getPost, { postId: p })).toMatchObject({
    title: 'Edited',
    edited: true,
  });
  const reportId = await b.mutation(api.campusForum.reportContent, { postId: p, reason: 'spam' });
  expect(await b.mutation(api.campusForum.reportContent, { postId: p, reason: 'spam' })).toBe(
    reportId,
  );
  await expect(b.query(api.campusForum.listReports, { paginationOpts: page })).rejects.toThrow();
  await expect(
    b.mutation(api.campusForum.resolveReport, { reportId, hide: true }),
  ).rejects.toThrow();
  await admin.mutation(api.campusForum.resolveReport, { reportId, hide: true });
  expect(await a.query(api.campusForum.getPost, { postId: p })).toBeNull();
  expect((await replies(b, p)).page).toEqual([]);
  expect((await a.query(api.campusForum.listPosts, { paginationOpts: page })).page).toEqual([]);
  await expect(
    b.mutation(api.campusForum.addReply, { postId: p, text: 'No', requestId: 'blocked' }),
  ).rejects.toThrow();
  expect(await t.run((ctx) => ctx.db.query('campusAdminAuditLogs').collect())).toHaveLength(1);
  await a.mutation(api.campusForum.deleteContent, { postId: p });
  expect((await t.run((ctx) => ctx.db.get(p)))?.text).toBe('');
});
test('reply moderation removes text and notices while keeping later replies; dismiss leaves content', async () => {
  const t = makeTest(),
    a = await ordinaryUser(t, 'a'),
    b = await ordinaryUser(t, 'b'),
    admin = t.withIdentity(identity('admin', adminEmail));
  const p = await create(a);
  const r = await b.mutation(api.campusForum.addReply, {
    postId: p,
    text: 'Reported reply',
    requestId: 'r',
  });
  const reportId = await a.mutation(api.campusForum.reportContent, {
    postId: p,
    replyId: r,
    reason: 'harassment',
  });
  await admin.mutation(api.campusForum.resolveReport, { reportId, hide: true });
  expect((await replies(a, p)).page[0]).toMatchObject({ text: '', visibility: 'hidden' });
  expect(await a.query(api.campusForum.unreadCount, {})).toBe(0);
  const report2 = await b.mutation(api.campusForum.reportContent, { postId: p, reason: 'other' });
  await admin.mutation(api.campusForum.resolveReport, { reportId: report2, hide: false });
  expect(await a.query(api.campusForum.getPost, { postId: p })).not.toBeNull();
});
test('account deletion unlinks forum authors and reporters, clears personal notices and preserves public text', async () => {
  const t = makeTest(),
    a = await ordinaryUser(t, 'a'),
    b = await ordinaryUser(t, 'b');
  const p = await create(a),
    other = await create(b);
  const r = await a.mutation(api.campusForum.addReply, {
    postId: other,
    text: 'Public contribution',
    requestId: 'r',
  });
  await b.mutation(api.campusForum.addReply, { postId: p, text: 'Hello', requestId: 'b' });
  await a.mutation(api.campusForum.reportContent, { postId: other, reason: 'other' });
  while (await t.run((ctx) => anonymizeForumBatch(ctx, identity('a').tokenIdentifier))) {}
  expect(await t.run((ctx) => ctx.db.get(p))).toMatchObject({
    nickname: 'Former student',
    text: 'Where do you eat?',
  });
  expect(await t.run((ctx) => ctx.db.get(r))).toMatchObject({
    nickname: 'Former student',
    text: 'Public contribution',
  });
  expect((await t.run((ctx) => ctx.db.get(p)))?.authorToken).toBeUndefined();
  expect(
    await t.run((ctx) =>
      ctx.db
        .query('forumNotices')
        .withIndex('byRecipient', (q) => q.eq('recipientToken', identity('a').tokenIdentifier))
        .collect(),
    ),
  ).toEqual([]);
  expect(
    (await t.run((ctx) => ctx.db.query('forumReports').collect()))[0].reporterToken,
  ).toBeUndefined();
});

test('the account-deletion worker processes forum rows and prevents new writes during cleanup', async () => {
  const t = makeTest();
  const a = await ordinaryUser(t, 'user_forum_deleted');
  const b = await ordinaryUser(t, 'b');
  const postId = await create(a);
  await b.mutation(api.campusForum.addReply, { postId, text: 'Hello', requestId: 'r' });
  const jobId = await t.run((ctx) =>
    ctx.db.insert('campusAccountDeletionJobs', {
      clerkUserId: 'user_forum_deleted',
      tokenIdentifier: identity('user_forum_deleted').tokenIdentifier,
      email: 'user_forum_deleted@mails.tsinghua.edu.cn',
      nicknameSnapshot: 'Deleted',
      universityId: 'thu_town',
      status: 'processing',
      phase: 'issues',
      playerIds: [],
      playerRefs: [],
      retryCount: 0,
      requestedAt: Date.now(),
      updatedAt: Date.now(),
      clerkDeletedAt: Date.now(),
    }),
  );
  await expect(
    a.mutation(api.campusForum.addReply, { postId, text: 'Race', requestId: 'race' }),
  ).rejects.toThrow('Account access has been revoked.');
  for (let i = 0; i < 60; i++) {
    if (!(await t.run((ctx) => ctx.db.get(jobId)))) break;
    await t.mutation(internal.campusAccountDeletion.runAccountDeletionBatch, { jobId });
  }
  expect(await t.run((ctx) => ctx.db.get(jobId))).toBeNull();
  const post = await b.query(api.campusForum.getPost, { postId });
  expect(post).toMatchObject({
    nickname: 'Former student',
    text: 'Where do you eat?',
    isMine: false,
  });
  expect((await t.run((ctx) => ctx.db.get(postId)))?.authorToken).toBeUndefined();
  expect(await t.run((ctx) => ctx.db.query('forumNotices').collect())).toEqual([]);
});

test('hidden recent replies do not mask older valid unread notices', async () => {
  const t = makeTest();
  const a = await ordinaryUser(t, 'a'),
    b = await ordinaryUser(t, 'b');
  const postId = await create(a);
  await b.mutation(api.campusForum.addReply, { postId, text: 'Still unread', requestId: 'valid' });
  await t.run(async (ctx) => {
    for (let i = 1; i <= 101; i++) {
      const replyId = await ctx.db.insert('forumReplies', {
        universityId: 'thu_town',
        authorToken: identity('b').tokenIdentifier,
        nickname: 'b',
        avatar: 'f1',
        postId,
        text: 'Hidden',
        requestId: `hidden-${i}`,
        visibility: 'hidden',
        edited: false,
        createdAt: Date.now() + i,
        updatedAt: Date.now() + i,
      });
      await ctx.db.insert('forumNotices', {
        universityId: 'thu_town',
        recipientToken: identity('a').tokenIdentifier,
        postId,
        replyId,
        read: false,
        createdAt: Date.now() + i,
      });
    }
  });
  expect(await a.query(api.campusForum.unreadCount, {})).toBe(1);
});
