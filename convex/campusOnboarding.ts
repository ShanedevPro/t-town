import { belongsToTtown } from './schoolRegistry/town';
import { ConvexError, v } from 'convex/values';
import { mutation, query } from './_generated/server';
import { campusIdentityArgValidators, requireInvitedCampusActor } from './campus/identity';
import {
  GOLDIE_STEPS,
  GOLDIE_NPC_ROLE,
  normalizeGoldieProgress,
  transitionGoldie,
  type GoldieCommand,
  type GoldieProgress,
} from '../shared/goldie';

export const getProgress = query({
  args: campusIdentityArgValidators,
  handler: async (ctx, args) => {
    const actor = await requireInvitedCampusActor(ctx, args);
    const record = await ctx.db
      .query('campusOnboarding')
      .withIndex('byTokenIdentifier', (q) => q.eq('tokenIdentifier', actor.tokenIdentifier))
      .unique();
    return normalizeGoldieProgress(record?.progress);
  },
});
export const applyCommand = mutation({
  args: {
    ...campusIdentityArgValidators,
    expectedRevision: v.number(),
    requestId: v.string(),
    command: v.union(
      v.object({
        kind: v.literal('tour'),
        step: v.string(),
        status: v.union(v.literal('active'), v.literal('paused'), v.literal('completed')),
      }),
      v.object({ kind: v.union(v.literal('start'), v.literal('pause'), v.literal('resume')) }),
      v.object({ kind: v.literal('replay') }),
      v.object({
        kind: v.literal('event'),
        event: v.union(
          v.object({ type: v.literal('acknowledge'), step: v.string() }),
          v.object({
            type: v.union(
              v.literal('located'),
              v.literal('moved'),
              v.literal('composer_opened'),
              v.literal('npc_opened'),
              v.literal('social_draft_saved'),
              v.literal('council_opened'),
              v.literal('goldie_arrived'),
              v.literal('graduate'),
            ),
          }),
          v.object({
            type: v.union(
              v.literal('npc_replied'),
              v.literal('chat_ended'),
              v.literal('proposal_generated'),
              v.literal('proposal_saved'),
            ),
            sessionId: v.id('campusNpcChatSessions'),
          }),
        ),
      }),
    ),
  },
  handler: async (ctx, args) => {
    const actor = await requireInvitedCampusActor(ctx, args);
    const profile = await ctx.db
      .query('studentProfiles')
      .withIndex('byTokenIdentifier', (q) => q.eq('tokenIdentifier', actor.tokenIdentifier))
      .first();
    if (!profile) throw new ConvexError('Create your campus profile before starting orientation.');
    if (args.requestId.length < 1 || args.requestId.length > 100)
      throw new ConvexError('Invalid request.');
    const record = await ctx.db
      .query('campusOnboarding')
      .withIndex('byTokenIdentifier', (q) => q.eq('tokenIdentifier', actor.tokenIdentifier))
      .unique();
    if (
      record &&
      (record.lastRequestId === args.requestId || record.recentRequestIds?.includes(args.requestId))
    )
      return normalizeGoldieProgress(record.progress)!;
    if ((record?.progress.revision ?? -1) !== args.expectedRevision)
      throw new ConvexError('Your progress changed in another tab. Reopen Goldie to continue.');
    const command = args.command;
    if (record && record.progress.courseVersion >= 3 && command.kind !== 'tour')
      return normalizeGoldieProgress(record.progress)!;
    const acknowledgedStep =
      command.kind === 'event' && command.event.type === 'acknowledge' ? command.event.step : null;
    if (acknowledgedStep && !GOLDIE_STEPS.some((s) => s.id === acknowledgedStep))
      throw new ConvexError('Unknown objective.');
    if (command.kind === 'event' && 'sessionId' in command.event) {
      const event = command.event;
      const session = await ctx.db.get(event.sessionId);
      if (
        !session ||
        session.studentToken !== actor.tokenIdentifier ||
        !belongsToTtown(session) ||
        session.npcRole !== GOLDIE_NPC_ROLE
      )
        throw new ConvexError('Continue with your campus life conversation.');
      const messages = await ctx.db
        .query('campusNpcChatMessages')
        .withIndex('session', (q) => q.eq('sessionId', session._id))
        .collect();
      if (
        !messages.some((m) => m.author === 'student') ||
        !messages.some((m) => m.author === 'npc')
      )
        throw new ConvexError('Wait for the NPC reply before continuing.');
      if (event.type !== 'npc_replied' && session.status !== 'ended')
        throw new ConvexError('End the conversation before drafting.');
    }
    let progress: GoldieProgress;
    try {
      progress = transitionGoldie(
        normalizeGoldieProgress(record?.progress),
        args.command as GoldieCommand,
        Date.now(),
      );
    } catch (error) {
      throw new ConvexError(error instanceof Error ? error.message : 'Unable to save progress.');
    }
    const patch = {
      progress,
      campusId: record?.campusId ?? actor.universityId,
      lastRequestId: args.requestId,
      recentRequestIds: [...(record?.recentRequestIds ?? []), args.requestId].slice(-32),
      updatedAt: Date.now(),
    };
    if (record) await ctx.db.patch(record._id, patch);
    else
      await ctx.db.insert('campusOnboarding', {
      townId: 'ttown', tokenIdentifier: actor.tokenIdentifier, ...patch });
    return progress;
  },
});
