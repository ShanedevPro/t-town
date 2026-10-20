import { seedAdmission } from '../tests/helpers/admission';
import { jest } from '@jest/globals';
import { convexTest } from 'convex-test';
import schema from './schema';
import { api, internal } from './_generated/api';
import { defaultCampusMetrics } from './campus/config';
import type { Doc } from './_generated/dataModel';

const modules = {
  './_generated/server.js': () => import('./_generated/server.js'),
  './campus.ts': () => import('./campus'),
  './campusSocial.ts': () => import('./campusSocial'),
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
const asAdmin = (t: Test) => t.withIdentity(identity('admin', adminEmail));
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

describe('social-card moderation survives renewal', () => {
  test.each([
    'Join our study group at https://example.invalid/study',
    'Join our study group by contacting me on WeChat',
  ])('keeps review-triggering content pending: %s', async (body) => {
    const t = makeTest();
    const author = await ordinaryUser(t, 'author');
    const reader = await ordinaryUser(t, 'reader');
    const post = (await author.mutation(api.campusSocial.upsertSocialPost, {
      category: 'buddy',
      title: 'Study group',
      body,
      tags: ['study'],
    })) as Doc<'campusSocialSignals'>;
    expect(post.visibility).toBe('pending_review');
    expect((await reader.query(api.campusSocial.listSocialPosts, {})).posts).toHaveLength(0);
    await author.mutation(api.campusSocial.renewSocialPost, {});
    expect((await reader.query(api.campusSocial.listSocialPosts, {})).posts).toHaveLength(0);
    const review = await asAdmin(t).query(api.campusSocial.listSocialReports, {});
    expect(review.pendingSignals).toHaveLength(1);
    expect((await t.run((ctx) => ctx.db.get(post._id)))?.visibility).toBe('pending_review');
  });

  test('allows renewal after explicit moderator approval and preserves later hiding', async () => {
    const t = makeTest();
    const author = await ordinaryUser(t, 'author');
    const reader = await ordinaryUser(t, 'reader');
    const post = (await author.mutation(api.campusSocial.upsertSocialPost, {
      category: 'buddy',
      title: 'Study group',
      body: 'Meet our study group at https://example.invalid/study',
      tags: ['study'],
    })) as Doc<'campusSocialSignals'>;
    await expect(
      author.mutation(api.campusSocial.restoreSocialSignal, { signalId: post._id }),
    ).rejects.toThrow('Admin access');
    await asAdmin(t).mutation(api.campusSocial.restoreSocialSignal, { signalId: post._id });
    await author.mutation(api.campusSocial.pauseSocialPost, {});
    jest.advanceTimersByTime(8 * 24 * 60 * 60 * 1000);
    await author.mutation(api.campusSocial.renewSocialPost, {});
    expect((await reader.query(api.campusSocial.listSocialPosts, {})).posts).toHaveLength(1);
    await asAdmin(t).mutation(api.campusSocial.hideSocialSignal, {
      signalId: post._id,
      reason: 'Moderator decision',
    });
    await author.mutation(api.campusSocial.renewSocialPost, {});
    expect((await reader.query(api.campusSocial.listSocialPosts, {})).posts).toHaveLength(0);
    expect((await t.run((ctx) => ctx.db.get(post._id)))?.visibility).toBe('hidden');
  });

  test('removes moderated card copies from requester thread views while preserving messages and owner review', async () => {
    const t = makeTest();
    const author = await ordinaryUser(t, 'author');
    const reader = await ordinaryUser(t, 'reader');
    const post = (await author.mutation(api.campusSocial.upsertSocialPost, {
      category: 'buddy',
      title: 'Study group',
      body: 'Looking for a library study partner',
      tags: ['study'],
    })) as Doc<'campusSocialSignals'>;
    const greeting = 'I would like to join the study group';
    const { threadId } = await reader.mutation(api.campusSocial.createSocialThreadRequest, {
      signalId: post._id,
      body: greeting,
    });
    expect((await reader.query(api.campusSocial.getSocialThread, { threadId })).post?.body).toBe(
      post.body,
    );
    const moderatedBody = 'Join our study group at https://example.invalid/study';
    await author.mutation(api.campusSocial.upsertSocialPost, {
      category: 'buddy',
      title: 'Updated study group',
      body: moderatedBody,
      tags: ['study'],
    });
    const request = await reader.query(api.campusSocial.getSocialThread, { threadId });
    expect(request.status).toBe('pending');
    expect(request.post).toBeNull();
    expect(request.messages.map((message: { body: string }) => message.body)).toEqual([greeting]);
    expect((await reader.query(api.campusSocial.listSocialThreads, {}))[0].post).toBeNull();
    expect((await author.query(api.campusSocial.getSocialThread, { threadId })).post?.body).toBe(
      moderatedBody,
    );

    await asAdmin(t).mutation(api.campusSocial.restoreSocialSignal, { signalId: post._id });
    await author.mutation(api.campusSocial.pauseSocialPost, {});
    // Approved cards remain readable as conversation context even when no longer active.
    expect((await reader.query(api.campusSocial.getSocialThread, { threadId })).post?.body).toBe(
      moderatedBody,
    );
    await asAdmin(t).mutation(api.campusSocial.hideSocialSignal, {
      signalId: post._id,
      reason: 'Moderator decision',
    });
    const hidden = await reader.query(api.campusSocial.getSocialThread, { threadId });
    expect(hidden.post).toBeNull();
    expect(hidden.messages.map((message: { body: string }) => message.body)).toEqual([greeting]);
    expect((await reader.query(api.campusSocial.listSocialThreads, {}))[0].post).toBeNull();
  });
});

async function councilFixture(t: Test) {
  return t.run(async (ctx) => {
    const now = Date.now();
    const councilId = await ctx.db.insert('dailyCouncils', {
      universityId: 'thu_town',
      dateKey: '2026-09-07',
      issueIds: [],
      status: 'completed',
      createdAt: now,
      completedAt: now,
    });
    const rows = [];
    for (const [index, label] of ['public', 'moderated'].entries()) {
      const issueId = await ctx.db.insert('campusIssues', {
        universityId: 'thu_town',
        title: `${label} issue`,
        description: `${label} content`,
        category: 'other',
        authorNickname: 'test',
        authorSchoolOrDepartment: 'test',
        authorResidentialCollege: 'test',
        authorDisciplineFaction: 'test',
        supportCount: 0,
        opposeCount: 0,
        status: 'resolved',
        // Public legacy records have no visibility field and must remain visible.
        ...(index ? { visibility: 'visible' as const } : {}),
        createdAt: now + index,
        updatedAt: now + index,
      });
      await ctx.db.insert('npcStatements', {
        universityId: 'thu_town',
        councilId,
        issueId,
        speakerOrder: 0,
        npcRole: 'test',
        npcName: 'test',
        stance: 'support',
        statement: `${label} statement`,
        condition: `${label} condition`,
        concern: `${label} concern`,
        createdAt: now,
      });
      const decisionId = await ctx.db.insert('presidentDecisions', {
        universityId: 'thu_town',
        councilId,
        issueId,
        issueOrder: index,
        policyName: `${label} policy`,
        adoptionType: 'full',
        reason: `${label} reason`,
        summary: `${label} summary`,
        createdAt: now,
      });
      await ctx.db.insert('policyEffects', {
        universityId: 'thu_town',
        councilId,
        issueId,
        decisionId,
        issueOrder: index,
        beforeState: defaultCampusMetrics,
        delta: defaultCampusMetrics,
        afterState: defaultCampusMetrics,
        createdAt: now,
      });
      const newsId = await ctx.db.insert('campusNews', {
        universityId: 'thu_town',
        councilId,
        issueId,
        decisionId,
        issueOrder: index,
        title: `${label} news`,
        body: `${label} news body`,
        createdAt: now + index,
      });
      rows.push({ issueId, newsId });
    }
    await ctx.db.patch(councilId, { issueIds: rows.map((row) => row.issueId) });
    return { councilId, public: rows[0], moderated: rows[1] };
  });
}

describe('hidden governance content is removed from ordinary reads', () => {
  test('filters council copies and news while retaining internal history and restoration', async () => {
    const t = makeTest();
    const reader = await ordinaryUser(t, 'reader');
    const fixture = await councilFixture(t);
    await asAdmin(t).mutation(api.campusAdmin.hideIssue, {
      issueId: fixture.moderated.issueId,
      reason: 'Moderated content',
    });
    expect(await reader.query(api.campus.getLatestDailyCouncil, {})).toBeNull();
    expect(await reader.query(api.campus.listCampusNews, {})).toEqual([]);
    expect(
      await t.query(internal.campus.getLatestDailyCouncilInternal, { universityId: 'thu_town' }),
    ).toBeNull();
    expect(await t.run((ctx) => ctx.db.query('dailyCouncils').collect())).toHaveLength(1);
    await asAdmin(t).mutation(api.campusAdmin.restoreIssue, { issueId: fixture.moderated.issueId });
    expect(await reader.query(api.campus.listCampusNews, {})).toEqual([]);
  });

  test('does not expose orphaned or cross-campus news and council references', async () => {
    const t = makeTest();
    const reader = await ordinaryUser(t, 'reader');
    const fixture = await councilFixture(t);
    await t.run(async (ctx) => {
      await ctx.db.delete(fixture.moderated.issueId);
      await ctx.db.patch(fixture.public.issueId, { universityId: 'pku_town' });
    });
    expect(await reader.query(api.campus.getLatestDailyCouncil, {})).toBeNull();
    expect(await reader.query(api.campus.listCampusNews, { limit: 2 })).toHaveLength(0);
  });

  test('still denies signed-out and uninvited ordinary readers', async () => {
    const t = makeTest();
    await councilFixture(t);
    for (const ref of [api.campus.getLatestDailyCouncil, api.campus.listCampusNews]) {
      await expect(t.query(ref, {})).rejects.toThrow('Sign in');
      await expect(t.withIdentity(identity('uninvited')).query(ref, {})).rejects.toThrow(
        'Complete beta access',
      );
    }
  });
});
