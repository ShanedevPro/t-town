import { v } from 'convex/values';
import { internalAction, internalMutation, internalQuery } from './_generated/server';
import { internal } from './_generated/api';
import type { Doc, Id } from './_generated/dataModel';
import { isProtectedDeploymentEnv } from './campus/env';
import { getGovernanceNpcDescriptionsForUniversity } from './campus/npcs';
import { loadRelevantPrivateHistory } from './campus/privateNpcHistory';
import {
  loadNpcCampusContext,
  campusLookupRequestValidator,
  type CampusLookupRequest,
} from './campus/npcCampusContext';
import { generateNpcConversationTurn } from './campusNpcChats';
import { ambientChatCompletion } from './agent/conversation';
import { parseGameId } from './aiTown/ids';
import { generateGroundedProposal, selectProposalSources } from './campus/proposalDrafts';

function owner(tag: string) {
  if (isProtectedDeploymentEnv() || !/^[a-z0-9-]{1,40}$/.test(tag))
    throw new Error('Isolated development QA only.');
  return `qa:npc-context:${tag}`;
}

export const createFixture = internalMutation({
  args: { tag: v.string() },
  handler: async (ctx, { tag }) => {
    const studentToken = owner(tag);
    if (
      (
        await ctx.db
          .query('campusNpcChatSessions')
          .withIndex('byStudentToken', (q) => q.eq('studentToken', studentToken))
          .take(1)
      ).length
    )
      throw new Error('Fixture already exists.');
    const npcs = getGovernanceNpcDescriptionsForUniversity('thu_town');
    const now = Date.now();
    const worldId = await ctx.db.insert('worlds', {
      nextId: 100,
      historicalLocations: [],
      conversations: [],
      players: npcs.map((_, index) => ({
        id: `p:${index}`,
        lastInput: now,
        position: { x: index, y: 1 },
        facing: { dx: 0, dy: 1 },
        speed: 0,
      })),
      agents: npcs.map((_, index) => ({ id: `a:${index}`, playerId: `p:${index}` })),
    });
    const sessions = [];
    for (const [index, npc] of npcs.entries()) {
      await ctx.db.insert('playerDescriptions', {
        worldId,
        playerId: `p:${index}`,
        name: npc.name,
        description: npc.description,
        character: npc.character,
        governanceRole: npc.role,
        universityId: 'thu_town',
      });
      await ctx.db.insert('agentDescriptions', {
        worldId,
        agentId: `a:${index}`,
        identity: npc.identity,
        plan: npc.plan,
      });
      const oldSession = await ctx.db.insert('campusNpcChatSessions', {
        worldId,
        universityId: 'thu_town',
        studentToken,
        npcRole: npc.role,
        status: 'ended',
        createdAt: now - 86400000,
        updatedAt: now - 86399000,
      });
      await ctx.db.insert('campusNpcChatMessages', {
        sessionId: oldSession,
        worldId,
        universityId: 'thu_town',
        author: 'student',
        authorName: 'QA Student',
        text: 'I started learning the cello. 我最近开始学大提琴。',
        createdAt: now - 86400000,
      });
      await ctx.db.insert('campusNpcChatMessages', {
        sessionId: oldSession,
        worldId,
        universityId: 'thu_town',
        author: 'npc',
        authorName: npc.name,
        text: 'How is practice going? 练得怎么样？',
        createdAt: now - 86399000,
      });
      const sessionId = await ctx.db.insert('campusNpcChatSessions', {
        worldId,
        universityId: 'thu_town',
        studentToken,
        npcRole: npc.role,
        status: 'active',
        createdAt: now,
        updatedAt: now,
      });
      sessions.push({ sessionId, role: npc.role, name: npc.name, playerId: `p:${index}` });
    }
    const issueId = await ctx.db.insert('campusIssues', {
      universityId: 'thu_town',
      title: `QA ${tag} 晚间自习室 evening study room`,
      description: 'A proposal to open one quiet study room during exam weeks.',
      category: 'student_life',
      authorTokenIdentifier: studentToken,
      authorNickname: 'QA',
      authorSchoolOrDepartment: '',
      authorResidentialCollege: '',
      authorDisciplineFaction: 'science',
      status: 'resolved',
      visibility: 'visible',
      supportCount: 17,
      opposeCount: 4,
      createdAt: now,
      updatedAt: now,
    });
    const councilId = await ctx.db.insert('dailyCouncils', {
      universityId: 'thu_town',
      dateKey: `qa-${tag}`,
      issueIds: [issueId],
      status: 'completed',
      createdAt: now,
      completedAt: now,
    });
    await ctx.db.insert('presidentDecisions', {
      universityId: 'thu_town',
      councilId,
      issueId,
      issueOrder: 0,
      policyName: 'One-room trial',
      adoptionType: 'pilot',
      reason: 'Try one quiet room first and review student demand.',
      summary: 'Council approved a trial for one study room. Implementation is not recorded.',
      createdAt: now,
    });
    return { worldId, sessions, title: `QA ${tag} 晚间自习室 evening study room`, issueId };
  },
});

export const loadProbe = internalQuery({
  args: {
    tag: v.string(),
    sessionId: v.id('campusNpcChatSessions'),
    text: v.string(),
    language: v.union(v.literal('en'), v.literal('zh')),
  },
  handler: async (ctx, args) => {
    const studentToken = owner(args.tag);
    const session = await ctx.db.get(args.sessionId);
    if (!session || session.studentToken !== studentToken || args.text.length > 800)
      throw new Error('Invalid QA session.');
    const message = {
      _id: 'qa-current-message' as Id<'campusNpcChatMessages'>,
      _creationTime: Date.now(),
      sessionId: session._id,
      worldId: session.worldId,
      universityId: session.universityId,
      author: 'student' as const,
      authorName: 'QA Student',
      text: args.text,
      createdAt: Date.now(),
    } satisfies Doc<'campusNpcChatMessages'>;
    const history = await loadRelevantPrivateHistory(ctx.db, session, [message]);
    return {
      session: { ...session, preferredLanguage: args.language },
      messages: [message],
      history,
    };
  },
});

export const readRecords = internalQuery({
  args: {
    tag: v.string(),
    sessionId: v.id('campusNpcChatSessions'),
    request: campusLookupRequestValidator,
  },
  handler: async (ctx, args) => {
    const studentToken = owner(args.tag);
    const session = await ctx.db.get(args.sessionId);
    if (!session || session.studentToken !== studentToken) throw new Error('Invalid QA session.');
    return loadNpcCampusContext(ctx.db, session.universityId, args.request, session.npcRole);
  },
});

export const probe = internalAction({
  args: {
    tag: v.string(),
    sessionId: v.id('campusNpcChatSessions'),
    text: v.string(),
    language: v.union(v.literal('en'), v.literal('zh')),
    ambient: v.optional(v.boolean()),
    failLookup: v.optional(v.boolean()),
  },
  handler: async (ctx, args): Promise<unknown> => {
    owner(args.tag);
    const { session, messages, history } = await ctx.runQuery(
      internal.testingNpcContextQa.loadProbe,
      { tag: args.tag, sessionId: args.sessionId, text: args.text, language: args.language },
    );
    const lookups: CampusLookupRequest[] = [];
    let attempts = 0;
    const started = Date.now();
    if (args.ambient) {
      const npcs = getGovernanceNpcDescriptionsForUniversity('thu_town');
      const index = npcs.findIndex((npc) => npc.role === session.npcRole);
      const result = await ambientChatCompletion(
        ctx,
        session.worldId,
        parseGameId('players', `p:${index}`),
        true,
        {
          modelPurpose: 'fast',
          max_tokens: 350,
          beforeRequestAttempt: async () => {
            attempts++;
          },
          messages: [
            {
              role: 'system',
              content: `${npcs[index].identity}\nRespond in ${args.language === 'zh' ? 'Chinese' : 'English'}.`,
            },
            { role: 'user', content: args.text },
          ],
        },
      );
      return { content: result.content, attempts, ms: Date.now() - started };
    }
    const result = await generateNpcConversationTurn(
      session,
      messages,
      async () => {
        attempts++;
      },
      {
        history,
        campusLookup: async (request) => {
          lookups.push(request);
          if (args.failLookup) throw new Error('QA lookup unavailable');
          return ctx.runQuery(internal.campusNpcChats.readCampusContext, {
            sessionId: session._id,
            studentToken: session.studentToken,
            universityId: session.universityId,
            request,
          });
        },
        search: async () => {
          throw new Error('Web search not executed by context QA.');
        },
        allowDraft: true,
        draft: (ids) =>
          generateGroundedProposal(
            selectProposalSources(messages, ids),
            args.language,
            async () => {
              attempts++;
            },
          ),
      },
    );
    return {
      ...result,
      lookups,
      attempts,
      ms: Date.now() - started,
      recalledExcerpts: history.length,
    };
  },
});

export const cleanup = internalMutation({
  args: { tag: v.string() },
  handler: async (ctx, { tag }) => {
    const studentToken = owner(tag);
    const sessions = await ctx.db
      .query('campusNpcChatSessions')
      .withIndex('byStudentToken', (q) => q.eq('studentToken', studentToken))
      .take(30);
    const worlds = new Set(sessions.map((session) => session.worldId));
    for (const session of sessions) {
      const messages = await ctx.db
        .query('campusNpcChatMessages')
        .withIndex('universitySession', (q) =>
          q.eq('universityId', session.universityId).eq('sessionId', session._id),
        )
        .take(30);
      for (const message of messages) await ctx.db.delete(message._id);
      await ctx.db.delete(session._id);
    }
    const issues = await ctx.db
      .query('campusIssues')
      .withIndex('byAuthorTokenIdentifier', (q) => q.eq('authorTokenIdentifier', studentToken))
      .take(10);
    for (const issue of issues) {
      const decisions = await ctx.db
        .query('presidentDecisions')
        .withIndex('byIssueId', (q) => q.eq('issueId', issue._id))
        .take(10);
      for (const decision of decisions) {
        await ctx.db.delete(decision.councilId);
        await ctx.db.delete(decision._id);
      }
      await ctx.db.delete(issue._id);
    }
    for (const worldId of worlds) {
      for (const table of ['playerDescriptions', 'agentDescriptions'] as const) {
        const rows = await ctx.db
          .query(table)
          .withIndex('worldId', (q) => q.eq('worldId', worldId))
          .take(20);
        for (const row of rows) await ctx.db.delete(row._id);
      }
      await ctx.db.delete(worldId);
    }
    return {
      removedSessions: sessions.length,
      removedIssues: issues.length,
      removedWorlds: worlds.size,
    };
  },
});
