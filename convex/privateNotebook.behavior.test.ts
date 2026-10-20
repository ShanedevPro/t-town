import { seedAdmission } from '../tests/helpers/admission';
import { convexTest } from 'convex-test';
import schema from './schema';
import { api, internal } from './_generated/api';
import { EMPTY_PRIVATE_NOTES, notebookEditorText, notebookLength } from '../shared/privateNotebook';
const modules = {
  './_generated/server.js': () => import('./_generated/server.js'),
  './campusNpcChats.ts': () => import('./campusNpcChats'),
};
const issuer = 'https://notebook-test.invalid';
const previousEnv = { ...process.env };
beforeAll(() => {
  process.env.TTOWN_ENV = 'development';
  process.env.CLERK_JWT_ISSUER_DOMAIN = issuer;
  process.env.TTOWN_ALLOW_SIMULATED_IDENTITY = 'false';
  process.env.TTOWN_ALLOW_ANONYMOUS_IDENTITY = 'false';
});
afterAll(() => {
  process.env = previousEnv;
});
async function setup() {
  const t = convexTest(schema, modules);
  const token = `${issuer}|alice`;
  const sessionId = await t.run(async (ctx) => {
    await ctx.db.insert('studentProfiles', {
      tokenIdentifier: token,
      universityId: 'thu_town',
      nickname: 'Alice',
      avatar: 'f1',
      entryYear: 2026,
      studentStage: 'undergraduate',
      schoolOrDepartment: 'test',
      residentialCollege: 'test',
      disciplineFaction: 'test',
      createdAt: 1,
      updatedAt: 1,
    });
    await seedAdmission(ctx.db, token, 'alice@mails.tsinghua.edu.cn', 'thu_town');
    await ctx.db.insert('campusBetaInvites', {
      email: 'alice@mails.tsinghua.edu.cn',
      universityId: 'thu_town',
      status: 'used',
      tokenIdentifier: token,
      invitedBy: 'test',
      createdAt: 1,
      updatedAt: 1,
    });
    const worldId = await ctx.db.insert('worlds', {
      nextId: 0,
      players: [],
      agents: [],
      conversations: [],
    });
    return ctx.db.insert('campusNpcChatSessions', {
      worldId,
      universityId: 'thu_town',
      studentToken: token,
      npcRole: 'resident:jiahao',
      status: 'active',
      createdAt: 1,
      updatedAt: 1,
    });
  });
  const user = t.withIdentity({
    subject: 'alice',
    tokenIdentifier: token,
    email: 'alice@mails.tsinghua.edu.cn',
    emailVerified: true,
  });
  return { t, user, sessionId, token };
}
test('legacy reading is non-mutating; new saves preserve old fields and explicitly empty notes override them', async () => {
  const { t, user, sessionId, token } = await setup();
  const notes = { name: 'Alice', interest: 'AI', topic: 'prototype', shared: 'tea' };
  await user.mutation(api.campusNpcChats.savePrivateMemory, { sessionId, notes });
  const old = await user.query(api.campusNpcChats.getPrivateMemory, { sessionId });
  expect(notebookEditorText(old, 'en')).toContain('What to call you：Alice');
  expect(old).not.toHaveProperty('notebookText');
  expect(await user.query(api.campusNpcChats.getPrivateMemory, { sessionId })).toEqual(old);
  const context = () =>
    t.query(internal.campusNpcChats.loadPromptData, {
      sessionId,
      studentToken: token,
      universityId: 'thu_town',
    });
  expect((await context()).memory).toMatchObject(notes);
  await user.mutation(api.campusNpcChats.savePrivateNotebook, {
    sessionId,
    text: 'Remember our AI prototype.\nAsk about the first user.',
  });
  expect((await user.query(api.campusNpcChats.getPrivateMemory, { sessionId }))?.notes).toEqual(
    notes,
  );
  expect((await context()).memory).toMatchObject({
    name: '',
    notebookText: 'Remember our AI prototype.\nAsk about the first user.',
  });
  await user.mutation(api.campusNpcChats.savePrivateNotebook, { sessionId, text: '' });
  const cleared = await user.query(api.campusNpcChats.getPrivateMemory, { sessionId });
  expect(cleared?.notebookText).toBe('');
  expect(cleared?.notes).toEqual(notes);
  expect(notebookEditorText(cleared, 'zh')).toBe('');
  expect((await context()).memory).toMatchObject({ ...EMPTY_PRIVATE_NOTES, notebookText: '' });
});
test('enforces 1000 Unicode characters and keeps saved text unchanged on failure', async () => {
  const { user, sessionId } = await setup();
  const text = '😊'.repeat(1000);
  expect(notebookLength(text)).toBe(1000);
  await user.mutation(api.campusNpcChats.savePrivateNotebook, { sessionId, text });
  await expect(
    user.mutation(api.campusNpcChats.savePrivateNotebook, { sessionId, text: text + 'a' }),
  ).rejects.toThrow('1,000');
  expect((await user.query(api.campusNpcChats.getPrivateMemory, { sessionId }))?.notebookText).toBe(
    text,
  );
});
test('rejects another student and campus, including ended sessions', async () => {
  const { t, user, sessionId } = await setup();
  await user.mutation(api.campusNpcChats.savePrivateNotebook, { sessionId, text: 'private' });
  const bobToken = `${issuer}|bob`;
  await t.run(async (ctx) => {
    await ctx.db.insert('studentProfiles', {
      tokenIdentifier: bobToken,
      universityId: 'thu_town',
      nickname: 'Bob',
      avatar: 'f1',
      entryYear: 2026,
      studentStage: 'undergraduate',
      schoolOrDepartment: 'test',
      residentialCollege: 'test',
      disciplineFaction: 'test',
      createdAt: 1,
      updatedAt: 1,
    });
    await seedAdmission(ctx.db, bobToken, 'bob@mails.tsinghua.edu.cn', 'thu_town');
    await ctx.db.insert('campusBetaInvites', {
      email: 'bob@mails.tsinghua.edu.cn',
      universityId: 'thu_town',
      status: 'used',
      tokenIdentifier: bobToken,
      invitedBy: 'test',
      createdAt: 1,
      updatedAt: 1,
    });
    await ctx.db.patch(sessionId, { status: 'ended' });
  });
  const bob = t.withIdentity({
    subject: 'bob',
    tokenIdentifier: bobToken,
    email: 'bob@mails.tsinghua.edu.cn',
    emailVerified: true,
  });
  await expect(bob.query(api.campusNpcChats.getPrivateMemory, { sessionId })).rejects.toThrow(
    'Conversation not found',
  );
  await expect(
    bob.mutation(api.campusNpcChats.savePrivateNotebook, { sessionId, text: 'overwrite' }),
  ).rejects.toThrow('Conversation not found');
  const otherCampusSession = await t.run(async (ctx) => {
    const source = (await ctx.db.get(sessionId))!;
    return ctx.db.insert('campusNpcChatSessions', {
      worldId: source.worldId,
      universityId: 'pku_town',
      studentToken: source.studentToken,
      npcRole: source.npcRole,
      status: 'active',
      createdAt: 1,
      updatedAt: 1,
    });
  });
  await expect(
    user.mutation(api.campusNpcChats.savePrivateNotebook, {
      sessionId: otherCampusSession,
      text: 'overwrite',
    }),
  ).rejects.toThrow('Sign in to use private memory.');
  expect((await user.query(api.campusNpcChats.getPrivateMemory, { sessionId }))?.notebookText).toBe(
    'private',
  );
  await user.mutation(api.campusNpcChats.savePrivateNotebook, {
    sessionId,
    text: 'notes after ending',
  });
  expect((await user.query(api.campusNpcChats.getPrivateMemory, { sessionId }))?.notebookText).toBe(
    'notes after ending',
  );
});
