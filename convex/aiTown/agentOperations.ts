import { v } from 'convex/values';
import { makeFunctionReference } from 'convex/server';
import type { Id } from '../_generated/dataModel';
import type { ActionCtx } from '../_generated/server';
import { internalAction } from '../_generated/server';
import { WorldMap, serializedWorldMap } from './worldMap';
import { rememberConversation } from '../agent/memory';
import { GameId, agentId, conversationId, playerId } from './ids';
import {
  continueConversationMessage,
  leaveConversationMessage,
  startConversationMessage,
} from '../agent/conversation';
import { assertNever } from '../util/assertNever';
import { serializedAgent } from './agent';
import { ACTIVITIES, ACTIVITY_COOLDOWN, CONVERSATION_COOLDOWN } from '../constants';
import { internal } from '../_generated/api';
import { sleep } from '../util/sleep';
import { serializedPlayer } from './player';
import { chooseCampusWanderDestination } from './spawn';
import type { AutonomousAgentOperation } from './autonomousAgentQuota';

const reserveAutonomousAgentOperationRef = makeFunctionReference<
  'mutation',
  { worldId: Id<'worlds'>; operation: AutonomousAgentOperation },
  boolean
>('aiTown/autonomousAgentQuota:reserveAutonomousAgentOperation');

type RememberConversationArgs = {
  worldId: Id<'worlds'>;
  playerId: string;
  agentId: string;
  conversationId: string;
  operationId: string;
};

type GenerateMessageArgs = RememberConversationArgs & {
  otherPlayerId: string;
  type: 'start' | 'continue' | 'leave';
  messageUuid: string;
};

type AgentOperationDependencies = {
  reserve: (
    ctx: ActionCtx,
    worldId: Id<'worlds'>,
    operation: AutonomousAgentOperation,
  ) => Promise<boolean>;
  rememberConversation: typeof rememberConversation;
  startConversationMessage: typeof startConversationMessage;
  continueConversationMessage: typeof continueConversationMessage;
  leaveConversationMessage: typeof leaveConversationMessage;
};

const defaultAgentOperationDependencies: AgentOperationDependencies = {
  reserve: async (ctx, worldId, operation) => {
    try {
      return await ctx.runMutation(reserveAutonomousAgentOperationRef, { worldId, operation });
    } catch {
      return false;
    }
  },
  rememberConversation,
  startConversationMessage,
  continueConversationMessage,
  leaveConversationMessage,
};

async function reserveSafely(
  dependencies: AgentOperationDependencies,
  ctx: ActionCtx,
  worldId: Id<'worlds'>,
  operation: AutonomousAgentOperation,
) {
  try {
    return await dependencies.reserve(ctx, worldId, operation);
  } catch {
    return false;
  }
}

async function finishRememberConversation(ctx: ActionCtx, args: RememberConversationArgs) {
  await ctx.runMutation(internal.aiTown.main.sendInput, {
    worldId: args.worldId,
    name: 'finishRememberConversation',
    args: {
      agentId: args.agentId,
      operationId: args.operationId,
    },
  });
}

async function finishBudgetLimitedMessage(ctx: ActionCtx, args: GenerateMessageArgs) {
  await ctx.runMutation(internal.aiTown.main.sendInput, {
    worldId: args.worldId,
    name: 'agentFinishSendingMessage',
    args: {
      conversationId: args.conversationId,
      agentId: args.agentId,
      timestamp: Date.now(),
      leaveConversation: true,
      skipMessage: true,
      operationId: args.operationId,
    },
  });
}

export async function runAgentRememberConversation(
  ctx: ActionCtx,
  args: RememberConversationArgs,
  dependencies = defaultAgentOperationDependencies,
) {
  const allowed = await reserveSafely(dependencies, ctx, args.worldId, 'rememberConversation');
  if (!allowed) {
    await finishRememberConversation(ctx, args);
    return;
  }

  await dependencies.rememberConversation(
    ctx,
    args.worldId,
    args.agentId as GameId<'agents'>,
    args.playerId as GameId<'players'>,
    args.conversationId as GameId<'conversations'>,
  );
  await sleep(Math.random() * 1000);
  await finishRememberConversation(ctx, args);
}

export async function runAgentGenerateMessage(
  ctx: ActionCtx,
  args: GenerateMessageArgs,
  dependencies = defaultAgentOperationDependencies,
) {
  const allowed = await reserveSafely(dependencies, ctx, args.worldId, 'generateMessage');
  if (!allowed) {
    await finishBudgetLimitedMessage(ctx, args);
    return;
  }

  let generated: { text: string; leaveConversation: boolean };
  switch (args.type) {
    case 'start':
      generated = {
        text: await dependencies.startConversationMessage(
          ctx,
          args.worldId,
          args.conversationId as GameId<'conversations'>,
          args.playerId as GameId<'players'>,
          args.otherPlayerId as GameId<'players'>,
        ),
        leaveConversation: false,
      };
      break;
    case 'continue':
      generated = await dependencies.continueConversationMessage(
        ctx,
        args.worldId,
        args.conversationId as GameId<'conversations'>,
        args.playerId as GameId<'players'>,
        args.otherPlayerId as GameId<'players'>,
      );
      break;
    case 'leave':
      generated = {
        text: await dependencies.leaveConversationMessage(
          ctx,
          args.worldId,
          args.conversationId as GameId<'conversations'>,
          args.playerId as GameId<'players'>,
          args.otherPlayerId as GameId<'players'>,
        ),
        leaveConversation: true,
      };
      break;
    default:
      assertNever(args.type);
  }

  await ctx.runMutation(internal.aiTown.agentQueries.agentSendMessage, {
    worldId: args.worldId,
    conversationId: args.conversationId,
    agentId: args.agentId,
    playerId: args.playerId,
    text: generated.text,
    messageUuid: args.messageUuid,
    leaveConversation: generated.leaveConversation,
    operationId: args.operationId,
  });
}

export const agentRememberConversation = internalAction({
  args: {
    worldId: v.id('worlds'),
    playerId,
    agentId,
    conversationId,
    operationId: v.string(),
  },
  handler: async (ctx, args) => {
    await runAgentRememberConversation(ctx, args);
  },
});

export const agentGenerateMessage = internalAction({
  args: {
    worldId: v.id('worlds'),
    playerId,
    agentId,
    conversationId,
    otherPlayerId: playerId,
    operationId: v.string(),
    type: v.union(v.literal('start'), v.literal('continue'), v.literal('leave')),
    messageUuid: v.string(),
  },
  handler: async (ctx, args) => {
    await runAgentGenerateMessage(ctx, args);
  },
});

export const agentDoSomething = internalAction({
  args: {
    worldId: v.id('worlds'),
    player: v.object(serializedPlayer),
    agent: v.object(serializedAgent),
    map: v.object(serializedWorldMap),
    otherFreePlayers: v.array(v.object(serializedPlayer)),
    operationId: v.string(),
  },
  handler: async (ctx, args) => {
    const { player, agent } = args;
    const map = new WorldMap(args.map);
    const now = Date.now();
    // Don't try to start a new conversation if we were just in one.
    const justLeftConversation =
      agent.lastConversation && now < agent.lastConversation + CONVERSATION_COOLDOWN;
    // Don't try again if we recently tried to find someone to invite.
    const recentlyAttemptedInvite =
      agent.lastInviteAttempt && now < agent.lastInviteAttempt + CONVERSATION_COOLDOWN;
    const recentActivity = player.activity && now < player.activity.until + ACTIVITY_COOLDOWN;
    // Decide whether to do an activity or wander somewhere.
    if (!player.pathfinding) {
      if (recentActivity || justLeftConversation) {
        await sleep(Math.random() * 1000);
        await ctx.runMutation(internal.aiTown.main.sendInput, {
          worldId: args.worldId,
          name: 'finishDoSomething',
          args: {
            operationId: args.operationId,
            agentId: agent.id,
            destination: wanderDestination(map),
          },
        });
        return;
      } else {
        // TODO: have LLM choose the activity & emoji
        const activity = ACTIVITIES[Math.floor(Math.random() * ACTIVITIES.length)];
        await sleep(Math.random() * 1000);
        await ctx.runMutation(internal.aiTown.main.sendInput, {
          worldId: args.worldId,
          name: 'finishDoSomething',
          args: {
            operationId: args.operationId,
            agentId: agent.id,
            activity: {
              description: activity.description,
              emoji: activity.emoji,
              until: Date.now() + activity.duration,
            },
          },
        });
        return;
      }
    }
    const invitee =
      justLeftConversation || recentlyAttemptedInvite
        ? undefined
        : await ctx.runQuery(internal.aiTown.agentQueries.findConversationCandidate, {
            now,
            worldId: args.worldId,
            player: args.player,
            otherFreePlayers: args.otherFreePlayers,
          });

    // TODO: We hit a lot of OCC errors on sending inputs in this file. It's
    // easy for them to get scheduled at the same time and line up in time.
    await sleep(Math.random() * 1000);
    await ctx.runMutation(internal.aiTown.main.sendInput, {
      worldId: args.worldId,
      name: 'finishDoSomething',
      args: {
        operationId: args.operationId,
        agentId: args.agent.id,
        invitee,
        attemptedInvite: true,
      },
    });
  },
});

function wanderDestination(worldMap: WorldMap) {
  return chooseCampusWanderDestination(worldMap);
}
