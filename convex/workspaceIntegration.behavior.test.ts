import { jest } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { convexTest } from 'convex-test';
import { makeFunctionReference } from 'convex/server';
import schema from './schema';
import type { Id } from './_generated/dataModel';
const modules = {
  './_generated/server.js': () => import('./_generated/server.js'),
  './campusAccountDeletion.ts': () => import('./campusAccountDeletion'),
};
const run = makeFunctionReference<'mutation', { jobId: Id<'campusAccountDeletionJobs'> }, null>(
  'campusAccountDeletion:runAccountDeletionBatch',
);
test('one deletion job cleans pets, notebook, disclosure, forum and Signal ownership together', async () => {
  jest.useFakeTimers();
  const prior = process.env.TTOWN_ENV;
  process.env.TTOWN_ENV = 'development';
  try {
    const t = convexTest(schema, modules);
    const token = 'integration:deleted-user',
      now = Date.now();
    const ids = await t.run(async (ctx) => {
      const ownerId = await ctx.db.insert('petOwners', {
        ownerTokenIdentifier: token,
        universityId: 'thu_town',
        coins: 100,
        reservedCoins: 0,
        starterGranted: true,
        pityEmptyTrips: 0,
        createdAt: now,
        updatedAt: now,
      });
      const petId = await ctx.db.insert('pets', {
        ownerTokenIdentifier: token,
        ownerId,
        universityId: 'thu_town',
        species: 'cat',
        adoptionStatus: 'named',
        name: 'Fixture',
        personality: 'Private personality',
        energy: 100,
        mood: 100,
        knowledge: 1,
        charm: 1,
        creativity: 1,
        level: 1,
        growthPoints: 0,
        publicEncounters: false,
        lastRecoveredAt: now,
        createdAt: now,
        updatedAt: now,
      });
      const noteId = await ctx.db.insert('campusNpcMemories', {
        universityId: 'thu_town',
        studentToken: token,
        npcRole: 'resident:jiahao',
        notebookText: 'Private notebook',
        notes: { name: '', interest: '', topic: '', shared: '' },
        provenance: 'student_edited',
        updatedAt: now,
      });
      const disclosureId = await ctx.db.insert('townDailyDisclosures', {
        universityId: 'thu_town',
        studentToken: token,
        version: 'fixture',
        acceptedAt: now,
      });
      const postId = await ctx.db.insert('forumPosts', {
        universityId: 'thu_town',
        authorToken: token,
        nickname: 'Private name',
        avatar: 'f1',
        requestId: 'fixture',
        createdAt: now,
        updatedAt: now,
        edited: false,
        visibility: 'visible',
        title: 'Public post',
        text: 'Public body',
        replyCount: 0,
      });
      const signalId = await ctx.db.insert('campusSocialSignals', {
        allianceId: 'wudaokou',
        universityId: 'thu_town',
        ownerTokenIdentifier: token,
        intent: 'friends',
        promptKey: 'introduction',
        promptAnswer: 'Private card',
        displayGender: false,
        displayHometown: false,
        schemaVersion: 3,
        status: 'active',
        visibility: 'visible',
        expiresAt: 0,
        createdAt: now,
        updatedAt: now,
      });
      const threadId = await ctx.db.insert('campusSocialThreads', {
        allianceId: 'wudaokou',
        requesterUniversityId: 'thu_town',
        ownerUniversityId: 'thu_town',
        signalId,
        requesterTokenIdentifier: token,
        ownerTokenIdentifier: 'integration:other',
        status: 'active',
        lastMessageAt: now,
        expiresAt: 0,
        createdAt: now,
        updatedAt: now,
      });
      const messageId = await ctx.db.insert('campusSocialMessages', {
        allianceId: 'wudaokou',
        threadId,
        senderTokenIdentifier: token,
        body: 'Private student message',
        visibility: 'visible',
        createdAt: now,
      });
      const jobId = await ctx.db.insert('campusAccountDeletionJobs', {
        clerkUserId: 'fixture_deleted',
        tokenIdentifier: token,
        email: 'fixture@mails.tsinghua.edu.cn',
        nicknameSnapshot: 'Private name',
        status: 'processing',
        phase: 'coreIdentity',
        playerIds: [],
        playerRefs: [],
        retryCount: 0,
        requestedAt: now,
        clerkDeletedAt: now,
        updatedAt: now,
      });
      return { ownerId, petId, noteId, disclosureId, postId, jobId, signalId, threadId, messageId };
    });
    for (let i = 0; i < 80; i++) {
      if (!(await t.run((ctx) => ctx.db.get(ids.jobId)))) break;
      await t.mutation(run, { jobId: ids.jobId });
    }
    const state = await t.run(async (ctx) => ({
      owner: await ctx.db.get(ids.ownerId),
      pet: await ctx.db.get(ids.petId),
      note: await ctx.db.get(ids.noteId),
      disclosure: await ctx.db.get(ids.disclosureId),
      post: await ctx.db.get(ids.postId),
      job: await ctx.db.get(ids.jobId),
      signal: await ctx.db.get(ids.signalId),
      thread: await ctx.db.get(ids.threadId),
      message: await ctx.db.get(ids.messageId),
    }));
    expect(state.owner).toBeNull();
    expect(state.pet).toBeNull();
    expect(state.note).toBeNull();
    expect(state.disclosure).toBeNull();
    expect(state.job).toBeNull();
    expect(state.signal).toBeNull();
    expect(state.message).toBeNull();
    expect(state.thread?.status).toBe('closed');
    expect(state.thread?.requesterTokenIdentifier).not.toBe(token);
    expect(state.post).toMatchObject({ nickname: 'Former student', text: 'Public body' });
    expect(state.post?.authorToken).toBeUndefined();
  } finally {
    jest.useRealTimers();
    if (prior === undefined) delete process.env.TTOWN_ENV;
    else process.env.TTOWN_ENV = prior;
  }
});
test('notebook schema stays confined to private resident memories', () => {
  const text = readFileSync(new URL('./campus/schema.ts', import.meta.url), 'utf8');
  expect(text.match(/notebookText:/g)).toHaveLength(1);
  expect(text).toContain('campusNpcMemories: defineTable({\n    notebookText:');
});
