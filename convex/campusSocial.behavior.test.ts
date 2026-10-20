import { seedAdmission } from '../tests/helpers/admission';
import { convexTest } from 'convex-test';
import schema from './schema';
import { api } from './_generated/api';
import type { Doc } from './_generated/dataModel';

const modules = {
  './_generated/server.js': () => import('./_generated/server.js'),
  './campusSocial.ts': () => import('./campusSocial'),
};
const environment = {
  TTOWN_ENV: 'preview',
  TTOWN_ADMIN_EMAILS: 'test-admin@mails.tsinghua.edu.cn',
  CLERK_JWT_ISSUER_DOMAIN: 'https://social-test.invalid',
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
});
afterAll(() => {
  for (const [key, value] of Object.entries(previous)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

const makeTest = () => convexTest(schema, modules);
async function student(t: ReturnType<typeof makeTest>, id: string) {
  const actor = {
    subject: id,
    tokenIdentifier: `https://social-test.invalid|${id}`,
    email: `${id}@mails.tsinghua.edu.cn`,
    emailVerified: true,
  };
  await t.run(async (ctx) => {
    const now = Date.now();
    await ctx.db.insert('studentProfiles', {
      tokenIdentifier: actor.tokenIdentifier,
      universityId: 'thu_town',
      nickname: id,
      avatar: 'yellow-hoodie',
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
const draft = {
  category: 'buddy' as const,
  title: 'Photo walk',
  body: 'Join a campus photo walk this weekend.',
  tags: ['study', 'custom:校园摄影'],
};

test('publishes custom tags, reads them on the board and edits the same card', async () => {
  const t = makeTest();
  const author = await student(t, 'author');
  const reader = await student(t, 'reader');
  const saved = (await author.mutation(
    api.campusSocial.upsertSocialPost,
    draft,
  )) as Doc<'campusSocialSignals'>;
  expect(saved?.tags).toEqual(draft.tags);
  expect((await author.query(api.campusSocial.getMySocialPost, {}))?.tags).toEqual(draft.tags);
  expect((await reader.query(api.campusSocial.listSocialPosts, {})).posts[0].tags).toEqual(
    draft.tags,
  );
  const edited = await author.mutation(api.campusSocial.upsertSocialPost, {
    ...draft,
    tags: ['custom:Film club'],
  });
  expect(edited?._id).toBe(saved?._id);
  expect((await reader.query(api.campusSocial.listSocialPosts, {})).posts[0].tags).toEqual([
    'custom:Film club',
  ]);
});

test('rejects invalid tags at the mutation boundary without writing a card', async () => {
  const t = makeTest();
  const author = await student(t, 'author');
  for (const tags of [
    ['study', 'music', 'food', 'custom:Photo'],
    ['custom:'],
    ['custom:' + 'x'.repeat(25)],
  ]) {
    await expect(
      author.mutation(api.campusSocial.upsertSocialPost, { ...draft, tags }),
    ).rejects.toThrow('socialTags.');
  }
  expect(await author.query(api.campusSocial.getMySocialPost, {})).toBeNull();
});

test('applies existing public-text moderation to custom tags', async () => {
  const t = makeTest();
  const author = await student(t, 'author');
  const reader = await student(t, 'reader');
  const saved = (await author.mutation(api.campusSocial.upsertSocialPost, {
    ...draft,
    tags: ['custom:wechat hello'],
  })) as Doc<'campusSocialSignals'>;
  expect(saved?.visibility).toBe('pending_review');
  expect((await reader.query(api.campusSocial.listSocialPosts, {})).posts).toEqual([]);
});

test('keeps admitted PKU-affiliated cards in the shared town, including legacy filter requests', async () => {
  const t = makeTest();
  const author = await student(t, 'author');
  const reader = await student(t, 'reader');
  const saved = await author.mutation(api.campusSocial.upsertSocialPost, draft);
  await t.run(async (ctx) => {
    await ctx.db.patch(saved!._id, { universityId: 'pku_town' });
  });
  for (const universityFilter of [undefined, 'mine', 'alliance'] as const) {
    expect(
      (await reader.query(api.campusSocial.listSocialPosts, { universityFilter })).posts,
    ).toEqual([expect.objectContaining({ signalId: saved!._id, profile: expect.objectContaining({ universityId: 'pku_town' }) })]);
  }
});
