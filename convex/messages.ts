import { v } from 'convex/values';
import { internalQuery, mutation, query, type QueryCtx } from './_generated/server';
import type { Id } from './_generated/dataModel';
import { conversationId, playerId } from './aiTown/ids';
import { conversationLanguage } from './util/conversationLanguage';
import { authorizeConversationMembership } from './aiTown/publicInputAuthorization';
import { resolvePublicWorldActor } from './aiTown/publicWorldActor';
import { campusIdentityArgValidators, requireInvitedCampusActor } from './campus/identity';
import { getGovernanceNpcDescriptionsForUniversity } from './campus/npcs';
import { assertWorldCampusAccess } from './aiTown/worldSecurity';

// The native engine keeps conversations short. Bound spectator reads independently
// so malformed or older records cannot turn this into an unbounded history query.
export const NPC_CONVERSATION_MESSAGE_LIMIT = 20;

export const npcConversation = query({
  args: {
    worldId: v.id('worlds'),
    conversationId,
    ...campusIdentityArgValidators,
  },
  handler: async (ctx, args) => {
    const actor = await requireInvitedCampusActor(ctx, args);
    const status = await ctx.db
      .query('worldStatus')
      .withIndex('worldId', (q) => q.eq('worldId', args.worldId))
      .unique();
    if (!status) return null;
    assertWorldCampusAccess(actor.universityId, status.universityId);
    const world = await ctx.db.get(args.worldId);
    if (!world) return null;
    const active = world.conversations.find((item) => item.id === args.conversationId);
    const archived = active
      ? null
      : await ctx.db
          .query('archivedConversations')
          .withIndex('worldId', (q) => q.eq('worldId', args.worldId).eq('id', args.conversationId))
          .unique();
    const participantIds =
      active?.participants.map((item) => item.playerId) ?? archived?.participants;
    if (!participantIds || participantIds.length !== 2 || new Set(participantIds).size !== 2) {
      return null;
    }
    const npcIds = new Set(world.agents.map((agent) => agent.playerId));
    if (
      participantIds.some(
        (id) => !npcIds.has(id) || !world.players.some((p) => p.id === id && p.human === undefined),
      )
    ) {
      return null;
    }
    const roster = getGovernanceNpcDescriptionsForUniversity(actor.universityId);
    const participants = await Promise.all(
      participantIds.map(async (id) => {
        const description = await ctx.db
          .query('playerDescriptions')
          .withIndex('worldId', (q) => q.eq('worldId', args.worldId).eq('playerId', id))
          .unique();
        const npc = roster.find((item) => item.role === description?.governanceRole);
        return description?.universityId === actor.universityId && npc
          ? {
              playerId: id,
              name: description.name,
              role: npc.role,
              character: description.character,
            }
          : null;
      }),
    );
    if (participants.some((participant) => !participant)) return null;
    const messages = await ctx.db
      .query('messages')
      .withIndex('conversationId', (q) =>
        q.eq('worldId', args.worldId).eq('conversationId', args.conversationId),
      )
      .order('desc')
      .take(NPC_CONVERSATION_MESSAGE_LIMIT);
    // Never expose a transcript with an unexpected author, even if its
    // conversation metadata was incorrectly classified as NPC-only.
    if (messages.some((message) => !participantIds.includes(message.author))) return null;
    const isTyping = active?.isTyping;
    return {
      id: args.conversationId,
      status: active ? ('active' as const) : ('ended' as const),
      participants: participants.filter(
        (participant): participant is NonNullable<typeof participant> => participant !== null,
      ),
      messages: messages.reverse().map((message) => ({
        _id: message._id,
        author: message.author,
        authorName: participants.find((participant) => participant?.playerId === message.author)!
          .name,
        text: message.text,
        createdAt: message._creationTime,
      })),
      typingPlayerId:
        isTyping &&
        participantIds.includes(isTyping.playerId) &&
        !messages.some((message) => message.messageUuid === isTyping.messageUuid)
          ? isTyping.playerId
          : null,
    };
  },
});

async function loadMessages(
  ctx: Pick<QueryCtx, 'db'>,
  args: { worldId: Id<'worlds'>; conversationId: string },
) {
  const messages = await ctx.db
    .query('messages')
    .withIndex('conversationId', (q) =>
      q.eq('worldId', args.worldId).eq('conversationId', args.conversationId),
    )
    .collect();
  const out = [];
  for (const message of messages) {
    const playerDescription = await ctx.db
      .query('playerDescriptions')
      .withIndex('worldId', (q) => q.eq('worldId', args.worldId).eq('playerId', message.author))
      .first();
    if (!playerDescription) {
      throw new Error(`Invalid author ID: ${message.author}`);
    }
    out.push({ ...message, authorName: playerDescription.name });
  }
  return out;
}

export const listMessages = query({
  args: {
    worldId: v.id('worlds'),
    conversationId,
  },
  handler: async (ctx, args) => {
    const world = await ctx.db.get(args.worldId);
    if (!world) {
      throw new Error(`Invalid world ID: ${args.worldId}`);
    }
    const actor = await resolvePublicWorldActor(ctx);
    if (!actor.allowSimulatedIdentity) {
      const activePlayer = world.players.find(
        (candidate) => candidate.human === actor.tokenIdentifier,
      );
      const archivedPlayers = activePlayer
        ? []
        : await ctx.db
            .query('archivedPlayers')
            .withIndex('worldId', (q) => q.eq('worldId', args.worldId))
            .collect();
      const actorPlayer =
        activePlayer ??
        archivedPlayers.find((candidate) => candidate.human === actor.tokenIdentifier);
      if (!actorPlayer) {
        throw new Error('You are not a member of this conversation.');
      }

      const activeConversation = world.conversations.find(
        (candidate) => candidate.id === args.conversationId,
      );
      if (activeConversation) {
        authorizeConversationMembership({
          world,
          playerId: actorPlayer.id,
          conversationId: args.conversationId,
        });
      } else {
        const archivedConversation = await ctx.db
          .query('archivedConversations')
          .withIndex('worldId', (q) => q.eq('worldId', args.worldId).eq('id', args.conversationId))
          .unique();
        if (!archivedConversation?.participants.includes(actorPlayer.id)) {
          throw new Error('You are not a member of this conversation.');
        }
      }
    }
    return await loadMessages(ctx, args);
  },
});

export const listMessagesInternal = internalQuery({
  args: {
    worldId: v.id('worlds'),
    conversationId,
  },
  handler: loadMessages,
});

export const writeMessage = mutation({
  args: {
    worldId: v.id('worlds'),
    conversationId,
    messageUuid: v.string(),
    playerId,
    text: v.string(),
    language: v.optional(conversationLanguage),
  },
  handler: async () => {
    throw new Error(
      'Legacy shared conversations are internal-only. Use the private campus NPC chat.',
    );
  },
});
