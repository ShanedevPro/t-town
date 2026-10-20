import { seedAdmission } from '../tests/helpers/admission';
import { jest } from '@jest/globals';
import { convexTest } from 'convex-test';
import schema from './schema';
import { api, internal } from './_generated/api';
import type { Id } from './_generated/dataModel';

const modules = {
  './_generated/server.js': () => import('./_generated/server.js'),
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
    await seedAdmission(ctx.db, actor.tokenIdentifier, actor.email, 'thu_town');
    await ctx.db.insert('campusBetaInvites', {
      email: actor.email,
      universityId: 'thu_town',
      status: 'used',
      tokenIdentifier: actor.tokenIdentifier,
      invitedBy: 'test-admin',
      createdAt: now,
      updatedAt: now,
    });
  });
  return t.withIdentity(actor);
}

const proposal = {
  title: 'An evening study room',
  description: 'Open a quiet study room during exam weeks.',
  category: 'student_life',
};
const publish = (user: Awaited<ReturnType<typeof ordinaryUser>>, requestId = 'publish-1') =>
  user.mutation(api.campus.createCampusIssue, { ...proposal, requestId });
const comments = (user: Awaited<ReturnType<typeof ordinaryUser>>, issueId: Id<'campusIssues'>) =>
  user.query(api.campusDiscussion.listComments, {
    issueId,
    paginationOpts: { numItems: 40, cursor: null },
  });
async function conversation(t: Test, student = 'author') {
  return t.run(async (ctx) => {
    const now = Date.now();
    const worldId = await ctx.db.insert('worlds', {
      nextId: 1,
      agents: [],
      players: [],
      conversations: [],
      historicalLocations: [],
    });
    const sessionId = await ctx.db.insert('campusNpcChatSessions', {
      worldId,
      universityId: 'thu_town',
      studentToken: identity(student).tokenIdentifier,
      npcRole: 'resident:jiahao',
      targetPlayerId: 'p:npc',
      status: 'active',
      preferredLanguage: 'en',
      createdAt: now,
      updatedAt: now,
    });
    const turnId = await ctx.db.insert('campusNpcChatTurns', {
      sessionId,
      worldId,
      universityId: 'thu_town',
      studentToken: identity(student).tokenIdentifier,
      requestId: 'chat-1',
      studentText: proposal.description,
      status: 'pending',
      createdAt: now,
      updatedAt: now,
    });
    const studentMessageId = await ctx.db.insert('campusNpcChatMessages', {
      sessionId,
      worldId,
      universityId: 'thu_town',
      turnId,
      author: 'student',
      authorName: student,
      text: proposal.description,
      createdAt: now,
    });
    await ctx.db.patch(turnId, { studentMessageId });
    return { sessionId, turnId, studentMessageId };
  });
}
function complete(t: Test, convo: Awaited<ReturnType<typeof conversation>>) {
  return t.mutation(internal.campusNpcChats.completeStudentTurn, {
    turnId: convo.turnId,
    studentToken: identity('author').tokenIdentifier,
    universityId: 'thu_town',
    text: 'I prepared a private draft. Take a look when you like.',
    endConversation: false,
    proposalDraft: { ...proposal, sourceMessageIds: [convo.studentMessageId] },
  });
}

async function historicalIssue(t: Test) {
  return t.run((ctx) =>
    ctx.db.insert('campusIssues', {
      universityId: 'thu_town',
      ...proposal,
      authorNickname: 'author',
      authorTokenIdentifier: identity('author').tokenIdentifier,
      authorSchoolOrDepartment: 'test',
      authorResidentialCollege: '',
      authorDisciplineFaction: 'test',
      status: 'active',
      supportCount: 0,
      opposeCount: 0,
      createdAt: 1,
      updatedAt: 1,
    }),
  );
}
async function historicalComment(t: Test, issueId: Id<'campusIssues'>) {
  return t.run((ctx) =>
    ctx.db.insert('campusIssueComments', {
      universityId: 'thu_town',
      issueId,
      authorNickname: 'author',
      authorTokenIdentifier: identity('author').tokenIdentifier,
      avatar: 'f1',
      text: 'My public idea',
      requestId: 'legacy',
      visibility: 'visible',
      createdAt: 1,
      updatedAt: 1,
    }),
  );
}
test('cached clients cannot publish, vote or comment; queries are empty and data survives', async () => {
  const t = makeTest(),
    author = await ordinaryUser(t, 'author');
  const issueId = await historicalIssue(t);
  await expect(publish(author)).rejects.toThrow('FEATURE_RETIRED');
  await expect(
    author.mutation(api.campus.voteOnCampusIssue, { issueId, voteType: 'support' }),
  ).rejects.toThrow('FEATURE_RETIRED');
  await expect(
    author.mutation(api.campusDiscussion.addComment, { issueId, text: 'new', requestId: 'new' }),
  ).rejects.toThrow('FEATURE_RETIRED');
  expect(await comments(author, issueId)).toEqual({ page: [], isDone: true, continueCursor: '' });
  expect(await author.query(api.campus.getCampusRanking, {})).toEqual({ rows: [] });
  expect(await t.run((ctx) => ctx.db.get(issueId))).toMatchObject({
    supportCount: 0,
    authorNickname: 'author',
  });
  for (const table of ['campusIssueVotes', 'campusIssueComments', 'campusUserDailyQuotas'] as const)
    expect(await t.run((ctx) => ctx.db.query(table).collect())).toEqual([]);
});
test('an active resident reply ignores a stale proposal payload', async () => {
  const t = makeTest(),
    author = await ordinaryUser(t, 'author');
  const convo = await conversation(t);
  await complete(t, convo);
  expect(await t.run((ctx) => ctx.db.get(convo.turnId))).toMatchObject({ status: 'completed' });
  expect(await t.run((ctx) => ctx.db.query('campusProposalDrafts').collect())).toEqual([]);
  expect(
    await author.query(api.campusProposalDrafts.listForSession, { sessionId: convo.sessionId }),
  ).toEqual([]);
  expect(
    (await t.run((ctx) => ctx.db.query('campusNpcChatMessages').collect())).some(
      (m) => m.author === 'npc',
    ),
  ).toBe(true);
});
test('historical comment deletion still requires ownership and works after retirement', async () => {
  const t = makeTest(),
    author = await ordinaryUser(t, 'author'),
    other = await ordinaryUser(t, 'other');
  const issueId = await historicalIssue(t),
    commentId = await historicalComment(t, issueId);
  await expect(other.mutation(api.campusDiscussion.deleteComment, { commentId })).rejects.toThrow();
  await author.mutation(api.campusDiscussion.deleteComment, { commentId });
  expect(await t.run((ctx) => ctx.db.get(commentId))).toMatchObject({ visibility: 'deleted' });
});
test('account deletion still anonymizes historical authors', async () => {
  const t = makeTest();
  await ordinaryUser(t, 'author');
  const issueId = await historicalIssue(t),
    commentId = await historicalComment(t, issueId);
  const jobId = await t.run((ctx) =>
    ctx.db.insert('campusAccountDeletionJobs', {
      clerkUserId: 'author',
      tokenIdentifier: identity('author').tokenIdentifier,
      email: identity('author').email,
      nicknameSnapshot: 'author',
      universityId: 'thu_town',
      status: 'processing',
      phase: 'issues',
      playerIds: [],
      playerRefs: [],
      retryCount: 0,
      requestedAt: Date.now(),
      clerkDeletedAt: Date.now(),
      updatedAt: Date.now(),
    }),
  );
  for (let batch = 0; batch < 100; batch += 1) {
    const job = await t.run((ctx) => ctx.db.get(jobId));
    if (!job) break;
    expect(job.status).toBe('processing');
    await t.mutation(internal.campusAccountDeletion.runAccountDeletionBatch, { jobId });
  }
  expect(await t.run((ctx) => ctx.db.get(jobId))).toBeNull();
  const comment = await t.run((ctx) => ctx.db.get(commentId));
  expect(comment).toMatchObject({ authorNickname: 'Former student', text: 'My public idea' });
  expect(comment?.authorTokenIdentifier).toBeUndefined();
});
