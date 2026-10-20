import { jest } from '@jest/globals';
import { convexTest } from 'convex-test';
import schema from './schema';
import { internal } from './_generated/api';
import { attachPortrait } from './profilePortraitRecords';

const makeTest = () => convexTest(schema, {
  './_generated/server.js': () => import('./_generated/server.js'),
  './campusAccountDeletion.ts': () => import('./campusAccountDeletion'),
  './profilePortraitRecords.ts': () => import('./profilePortraitRecords'),
});
type Test = ReturnType<typeof makeTest>;
beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());
async function upload(t: Test, token = 'owner', status: 'active' | 'pending' = 'active') {
  return t.run(async (ctx) => {
    const storageId = await ctx.storage.store(new Blob(['portrait'], { type: 'image/webp' }));
    const id = await ctx.db.insert('profilePortraitUploads', { storageId, tokenIdentifier: token, status, createdAt: Date.now(), updatedAt: Date.now() });
    return { storageId, id, url: (await ctx.storage.getUrl(storageId))! };
  });
}
async function reference(t: Test, portraitUrl: string, kind: 'post' | 'reply', visibility: 'visible' | 'hidden' | 'deleted' = 'visible') {
  await t.run(async (ctx) => {
    const author = { universityId: 'thu_town', authorToken: 'owner', nickname: 'Student', avatar: 'f1', requestId: 'test', createdAt: Date.now(), updatedAt: Date.now(), edited: false, visibility };
    const postId = await ctx.db.insert('forumPosts', { ...author, authorToken: kind === 'post' ? 'owner' : 'someone-else', portraitUrl: kind === 'post' ? portraitUrl : undefined, title: 'Post', text: 'Body', replyCount: kind === 'reply' ? 1 : 0 });
    if (kind === 'reply') await ctx.db.insert('forumReplies', { ...author, portraitUrl, postId, text: 'Reply' });
  });
}

test.each(['post', 'reply'] as const)('keeps %s historical portraits on uploaded replacement and preset selection, until account deletion', async (kind) => {
  const t = makeTest(), old = await upload(t), next = await upload(t, 'owner', 'pending');
  await reference(t, old.url, kind, 'hidden');
  await t.run((ctx) => attachPortrait(ctx, 'owner', next.storageId, old.storageId));
  expect(await t.run((ctx) => ctx.storage.getUrl(old.storageId))).toBe(old.url);
  expect(await t.run((ctx) => ctx.db.get(old.id))).toMatchObject({ tokenIdentifier: 'owner', status: 'active' });
  await t.run((ctx) => attachPortrait(ctx, 'owner', undefined, old.storageId));
  await t.mutation(internal.profilePortraitRecords.expireUpload, { id: old.id });
  expect(await t.run((ctx) => ctx.storage.getUrl(old.storageId))).toBe(old.url);
  const jobId = await t.run((ctx) => ctx.db.insert('campusAccountDeletionJobs', { clerkUserId: 'user_owner', tokenIdentifier: 'owner', email: 'owner@school.test', nicknameSnapshot: 'Owner', status: 'processing', phase: 'coreIdentity', playerIds: [], retryCount: 0, requestedAt: Date.now(), clerkDeletedAt: Date.now(), updatedAt: Date.now() }));
  for (let i = 0; i < 40 && await t.run((ctx) => ctx.db.get(jobId)); i++)
    await t.mutation(internal.campusAccountDeletion.runAccountDeletionBatch, { jobId });
  expect(await t.run((ctx) => ctx.db.get(jobId))).toBeNull();
  expect(await t.run((ctx) => ctx.storage.getUrl(old.storageId))).toBeNull();
  expect(await t.run((ctx) => ctx.db.get(old.id))).toBeNull();
  expect(await t.run((ctx) => ctx.storage.getUrl(next.storageId))).toBeNull();
});

test('unreferenced owned images are still deleted on replacement', async () => {
  const t = makeTest(), old = await upload(t), next = await upload(t, 'owner', 'pending');
  await t.run((ctx) => attachPortrait(ctx, 'owner', next.storageId, old.storageId));
  expect(await t.run((ctx) => ctx.storage.getUrl(old.storageId))).toBeNull();
  expect(await t.run((ctx) => ctx.db.get(old.id))).toBeNull();
  expect(await t.run((ctx) => ctx.db.get(next.id))).toMatchObject({ status: 'active' });
});

test('foreign uploads cannot be selected or deleted as a previous portrait', async () => {
  const t = makeTest(), own = await upload(t), foreign = await upload(t, 'someone-else');
  await expect(t.run((ctx) => attachPortrait(ctx, 'owner', foreign.storageId, own.storageId))).rejects.toThrow(/another account/);
  await t.run((ctx) => attachPortrait(ctx, 'owner', undefined, foreign.storageId));
  expect(await t.run((ctx) => ctx.storage.getUrl(own.storageId))).toBe(own.url);
  expect(await t.run((ctx) => ctx.storage.getUrl(foreign.storageId))).toBe(foreign.url);
});
