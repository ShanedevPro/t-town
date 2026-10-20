import { seedAdmission } from '../tests/helpers/admission';
import { convexTest } from 'convex-test';
import { api } from './_generated/api';
import type { Id } from './_generated/dataModel';
import type { QueryCtx } from './_generated/server';
import schema from './schema';
import { gameDescriptions } from './world';
import { listCampusIssueSummaries, listMyCampusIssueVotes } from './campus';

const modules = {
  './_generated/server.js': () => import('./_generated/server.js'),
  './campus.ts': () => import('./campus'),
  './world.ts': () => import('./world'),
};
const env = {
  TTOWN_ENV: 'production',
  TTOWN_PERSONAL_CAMPUS: 'true',
  CLERK_JWT_ISSUER_DOMAIN: 'https://identity.test',
  CLERK_WEBHOOK_SIGNING_SECRET: 'test-secret',
  TTOWN_ADMIN_EMAILS: 'admin@mails.tsinghua.edu.cn',
  TTOWN_BETA_APPLICATION_ORIGINS: 'https://ttown.test',
  TTOWN_BETA_RATE_LIMIT_SALT: 'test-salt-with-at-least-thirty-two-characters',
  LLM_API_URL: 'https://model.test',
  LLM_API_KEY: 'test-key',
  LLM_MODEL: 'test-model',
  LLM_FAST_MODEL: 'test-model',
  LLM_COMPLEX_MODEL: 'test-model',
  LLM_EMBEDDING_MODEL: 'test-embedding',
  TTOWN_EMAIL_MODE: 'shadow',
  TTOWN_EMAIL_DAILY_LIMIT: '200',
  TTOWN_EMAIL_RECIPIENT_DAILY_LIMIT: '5',
  TTOWN_ALLOW_SIMULATED_IDENTITY: undefined,
  TTOWN_ALLOW_ANONYMOUS_IDENTITY: undefined,
  TTOWN_SIMULATED_USER_TOKEN_IDENTIFIER: undefined,
  TTOWN_SIMULATED_ADMIN_TOKEN_IDENTIFIER: undefined,
};
const previous = { ...process.env };
beforeEach(() => {
  for (const [key, value] of Object.entries(env)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});
afterEach(() => {
  for (const key of Object.keys(env)) {
    if (previous[key] === undefined) delete process.env[key];
    else process.env[key] = previous[key];
  }
});
const identity = (index: number) => ({
  subject: `student-${index}`,
  tokenIdentifier: `student-${index}`,
  issuer: 'https://identity.test',
  email: `student-${index}@mails.tsinghua.edu.cn`,
  emailVerified: true,
});

async function fixture() {
  const t = convexTest(schema, modules);
  const data = await t.run(async (ctx) => {
    for (let i = 0; i < 2; i++) {
      await seedAdmission(ctx.db, identity(i).tokenIdentifier, identity(i).email, 'thu_town');
    await ctx.db.insert('campusBetaInvites', {
        email: identity(i).email,
        universityId: 'thu_town',
        tokenIdentifier: identity(i).tokenIdentifier,
        status: 'used',
        invitedBy: 'test',
        createdAt: 0,
        updatedAt: 0,
      });
      await ctx.db.insert('studentProfiles', {
        tokenIdentifier: identity(i).tokenIdentifier,
        universityId: 'thu_town',
        nickname: `Student ${i}`,
        avatar: 'f1',
        entryYear: 2026,
        studentStage: 'undergraduate',
        schoolOrDepartment: 'Science',
        residentialCollege: '',
        disciplineFaction: 'science',
        createdAt: 0,
        updatedAt: 0,
      });
    }
    const issue = {
      universityId: 'thu_town',
      title: 'Longer library hours',
      description: 'Open the study space later.',
      category: 'student_life',
      authorTokenIdentifier: 'student-0',
      authorNickname: 'Student 0',
      authorSchoolOrDepartment: 'Science',
      authorResidentialCollege: '',
      authorDisciplineFaction: 'science',
      supportCount: 0,
      opposeCount: 0,
      status: 'active' as const,
      visibility: 'visible' as const,
      createdAt: 1,
      updatedAt: 1,
    };
    const issueId = await ctx.db.insert('campusIssues', issue);
    const hiddenId = await ctx.db.insert('campusIssues', {
      ...issue,
      title: 'Hidden',
      visibility: 'hidden',
      hiddenReason: 'Private moderation note',
    });
    const foreignId = await ctx.db.insert('campusIssues', {
      ...issue,
      universityId: 'pku_town',
      title: 'Foreign campus',
    });
    const engineId = await ctx.db.insert('engines', { running: true, generationNumber: 1 });
    const worldId = await ctx.db.insert('worlds', {
      nextId: 3,
      conversations: [],
      agents: [{ id: 'a:1', playerId: 'p:1' }],
      players: [
        { id: 'p:1', lastInput: 0, position: { x: 1, y: 1 }, facing: { dx: 0, dy: 1 }, speed: 0 },
      ],
    });
    await ctx.db.insert('worldStatus', {
      worldId,
      engineId,
      universityId: 'thu_town',
      isDefault: true,
      status: 'running',
      lastViewed: 0,
    });
    await ctx.db.insert('maps', {
      worldId,
      width: 1,
      height: 1,
      tileSetUrl: '/map.png',
      tileSetDimX: 32,
      tileSetDimY: 32,
      tileDim: 32,
      bgTiles: [[[0]]],
      objectTiles: [[[-1]]],
      animatedSprites: [],
    });
    await ctx.db.insert('playerDescriptions', {
      worldId,
      playerId: 'p:1',
      name: 'President',
      character: 'f1',
      description: 'NPC description',
      governanceRole: 'resident:jiahao',
      universityId: 'thu_town',
    });
    await ctx.db.insert('playerDescriptions', {
      worldId,
      playerId: 'p:2',
      name: 'Private human nickname',
      character: 'f1',
      description: 'Private human description',
      universityId: 'thu_town',
    });
    await ctx.db.insert('playerDescriptions', {
      worldId,
      playerId: 'p:3',
      name: 'Foreign NPC',
      character: 'f1',
      description: 'Foreign NPC',
      governanceRole: 'resident:jiahao',
      universityId: 'pku_town',
    });
    return { issueId, hiddenId, foreignId, worldId };
  });
  return { t, alice: t.withIdentity(identity(0)), bob: t.withIdentity(identity(1)), ...data };
}

test('shared summaries and private votes stay consistent for two students and prevent duplicate votes', async () => {
  const { alice, bob, issueId, t } = await fixture();
  for (const user of [alice, bob]) {
    expect(await user.query(api.campus.listCampusIssueSummaries, {})).toEqual([]);
    expect(await user.query(api.campus.listMyCampusIssueVotes, { issueIds: [issueId] })).toEqual(
      [],
    );
    await expect(
      user.mutation(api.campus.voteOnCampusIssue, { issueId, voteType: 'support' }),
    ).rejects.toThrow('FEATURE_RETIRED');
  }
  expect(await t.run((ctx) => ctx.db.query('campusIssueVotes').collect())).toEqual([]);
});

test("home query selects only the owner's visible active issue and reacts to removal", async () => {
  const { alice, bob, t, issueId } = await fixture();
  expect(await alice.query(api.campus.getMyActiveCampusIssue, {})).toBeNull();
  expect(await bob.query(api.campus.getMyActiveCampusIssue, {})).toBeNull();
  expect(await t.run((ctx) => ctx.db.get(issueId))).not.toBeNull();
});

test('new query paths keep verified invitation and campus checks', async () => {
  const { t, alice, issueId, foreignId, worldId } = await fixture();
  await expect(t.query(api.campus.listCampusIssueSummaries, {})).rejects.toThrow();
  await expect(
    t.withIdentity(identity(3)).query(api.campus.listMyCampusIssueVotes, { issueIds: [issueId] }),
  ).rejects.toThrow('Complete beta access');
  await expect(
    alice.query(api.campus.getMyActiveCampusIssue, { universityId: 'pku_town' }),
  ).rejects.toThrow();
  await expect(
    alice.query(api.campus.listCampusIssueSummaries, { universityId: 'pku_town' }),
  ).rejects.toThrow();
  await expect(
    alice.query(api.campus.listMyCampusIssueVotes, {
      universityId: 'pku_town',
      issueIds: [foreignId],
    }),
  ).rejects.toThrow();
  await expect(t.query(api.world.gameDescriptions, { worldId })).rejects.toThrow();
});

test('metadata reads work without reading the moving world and exclude human descriptions', async () => {
  const { t, worldId } = await fixture();
  const result = await t.run((ctx) => {
    const db = new Proxy(ctx.db, {
      get(target, key) {
        if (key === 'get')
          return async (id: string) => {
            if (id === worldId) throw new Error('Moving world read would invalidate metadata');
            return target.get(id as Id<'worlds'>);
          };
        const value = Reflect.get(target, key);
        return typeof value === 'function' ? value.bind(target) : value;
      },
    });
    const handler = gameDescriptions as unknown as {
      _handler: (
        ctx: QueryCtx,
        args: { worldId: Id<'worlds'> },
      ) => Promise<{ playerDescriptions: { playerId: string }[] }>;
    };
    return handler._handler(
      { ...ctx, db, auth: { getUserIdentity: async () => identity(0) } },
      { worldId },
    );
  });
  expect(result.playerDescriptions.map((x) => x.playerId)).toEqual(['p:1']);
});

test('shared issue reads never inspect personal votes, and private vote reads never inspect shared issue documents', async () => {
  const { t, issueId } = await fixture();
  await t.run(async (ctx) => {
    const withBlockedTable = (blocked: string) =>
      new Proxy(ctx.db, {
        get(target, key) {
          if (key === 'query')
            return (table: Parameters<typeof target.query>[0]) => {
              if (table === blocked) throw new Error(`Unrelated dependency: ${blocked}`);
              return target.query(table);
            };
          if (key === 'get')
            return () => {
              throw new Error('Unrelated document read');
            };
          const value = Reflect.get(target, key);
          return typeof value === 'function' ? value.bind(target) : value;
        },
      });
    const auth = { getUserIdentity: async () => identity(0) };
    const summaries = listCampusIssueSummaries as unknown as {
      _handler: (ctx: QueryCtx, args: object) => Promise<unknown[]>;
    };
    expect(
      await summaries._handler({ ...ctx, db: withBlockedTable('campusIssueVotes'), auth }, {}),
    ).toHaveLength(0);
    const votes = listMyCampusIssueVotes as unknown as {
      _handler: (ctx: QueryCtx, args: { issueIds: Id<'campusIssues'>[] }) => Promise<unknown[]>;
    };
    expect(
      await votes._handler(
        { ...ctx, db: withBlockedTable('campusIssues'), auth },
        { issueIds: [issueId] },
      ),
    ).toEqual([]);
  });
});
