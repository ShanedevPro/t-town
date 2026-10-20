import { v } from 'convex/values';
import { internalMutation, internalQuery } from '../_generated/server';
import { PLAYER_CONVERSATION_COOLDOWN } from '../constants';
import { distance } from '../util/geometry';
import { agentId, conversationId, playerId } from './ids';
import { insertInput } from './insertInput';
import { serializedPlayer } from './player';
import { hasAutonomousAgentBudget } from './autonomousAgentQuota';

export const agentSendMessage = internalMutation({
  args: {
    worldId: v.id('worlds'),
    conversationId,
    agentId,
    playerId,
    text: v.string(),
    messageUuid: v.string(),
    leaveConversation: v.boolean(),
    operationId: v.string(),
  },
  handler: async (ctx, args) => {
    const world = await ctx.db.get(args.worldId);
    const agent = world?.agents.find((a) => a.id === args.agentId && a.playerId === args.playerId);
    const conversation = world?.conversations.find((c) => c.id === args.conversationId);
    if (
      !agent ||
      !world?.players.some((p) => p.id === args.playerId) ||
      !conversation?.participants.some((p) => p.playerId === args.playerId) ||
      agent.inProgressOperation?.operationId !== args.operationId
    )
      return;
    await ctx.db.insert('messages', {
      conversationId: args.conversationId,
      author: args.playerId,
      text: args.text,
      messageUuid: args.messageUuid,
      worldId: args.worldId,
    });
    await insertInput(ctx, args.worldId, 'agentFinishSendingMessage', {
      conversationId: args.conversationId,
      agentId: args.agentId,
      timestamp: Date.now(),
      leaveConversation: args.leaveConversation,
      operationId: args.operationId,
    });
  },
});

export const findConversationCandidate = internalQuery({
  args: {
    now: v.number(),
    worldId: v.id('worlds'),
    player: v.object(serializedPlayer),
    otherFreePlayers: v.array(v.object(serializedPlayer)),
  },
  handler: async (ctx, { now, worldId, player, otherFreePlayers }) => {
    if (!(await hasAutonomousAgentBudget(ctx, worldId, now))) return null;
    const { position } = player;
    const candidates = [];

    for (const otherPlayer of otherFreePlayers) {
      const lastMember = await ctx.db
        .query('participatedTogether')
        .withIndex('edge', (q) =>
          q.eq('worldId', worldId).eq('player1', player.id).eq('player2', otherPlayer.id),
        )
        .order('desc')
        .first();
      if (lastMember && now < lastMember.ended + PLAYER_CONVERSATION_COOLDOWN) {
        continue;
      }
      candidates.push({ id: otherPlayer.id, position: otherPlayer.position });
    }

    candidates.sort((a, b) => distance(a.position, position) - distance(b.position, position));
    return candidates[0]?.id;
  },
});
