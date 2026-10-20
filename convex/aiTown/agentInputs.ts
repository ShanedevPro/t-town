import { syncResidentAgents } from './residentSync';
import { isGovernanceRetired } from '../campus/governanceRetirement';
import { v } from 'convex/values';
import { agentId, conversationId, parseGameId } from './ids';
import { Player, activity } from './player';
import { Conversation, conversationInputs } from './conversation';
import { movePlayer } from './movement';
import { inputHandler } from './inputHandler';
import { point } from '../util/types';
import { AgentDescription } from './agentDescription';
import { Agent } from './agent';
import { PlayerDescription } from './playerDescription';
import { getGovernanceNpcDescriptionsForUniversity } from '../campus/npcs';
import { DEFAULT_UNIVERSITY_ID } from '../campus/config';
import { chooseCampusSpawnPosition, getLargestWalkableComponent } from './spawn';

export const agentInputs = {
  syncResidentAgents: inputHandler({
    args: { universityId: v.literal('thu_town') },
    handler: (game, now) => syncResidentAgents(game, now),
  }),
  finishRememberConversation: inputHandler({
    args: {
      operationId: v.string(),
      agentId,
    },
    handler: (game, now, args) => {
      const agentId = parseGameId('agents', args.agentId);
      const agent = game.world.agents.get(agentId);
      if (!agent) {
        return null;
      }
      if (
        !agent.inProgressOperation ||
        agent.inProgressOperation.operationId !== args.operationId
      ) {
        console.debug(`Agent ${agentId} isn't remembering ${args.operationId}`);
      } else {
        delete agent.inProgressOperation;
        delete agent.toRemember;
      }
      return null;
    },
  }),
  finishDoSomething: inputHandler({
    args: {
      operationId: v.string(),
      agentId: v.id('agents'),
      destination: v.optional(point),
      invitee: v.optional(v.id('players')),
      attemptedInvite: v.optional(v.boolean()),
      activity: v.optional(activity),
    },
    handler: (game, now, args) => {
      const agentId = parseGameId('agents', args.agentId);
      const agent = game.world.agents.get(agentId);
      if (!agent) {
        return null;
      }
      if (
        !agent.inProgressOperation ||
        agent.inProgressOperation.operationId !== args.operationId
      ) {
        console.debug(`Agent ${agentId} didn't have ${args.operationId} in progress`);
        return null;
      }
      delete agent.inProgressOperation;
      const player = game.world.players.get(agent.playerId)!;
      if (args.attemptedInvite) {
        agent.lastInviteAttempt = now;
      }
      if (args.invitee) {
        const inviteeId = parseGameId('players', args.invitee);
        const invitee = game.world.players.get(inviteeId);
        if (!invitee) {
          throw new Error(`Couldn't find player: ${inviteeId}`);
        }
        Conversation.start(game, now, player, invitee);
      }
      if (args.destination) {
        movePlayer(game, now, player, args.destination);
      }
      if (args.activity) {
        player.activity = args.activity;
      }
      return null;
    },
  }),
  agentFinishSendingMessage: inputHandler({
    args: {
      agentId,
      conversationId,
      timestamp: v.number(),
      operationId: v.string(),
      leaveConversation: v.boolean(),
      skipMessage: v.optional(v.boolean()),
    },
    handler: (game, now, args) => {
      const agentId = parseGameId('agents', args.agentId);
      const agent = game.world.agents.get(agentId);
      if (!agent) {
        return null;
      }
      const player = game.world.players.get(agent.playerId);
      if (!player) {
        throw new Error(`Couldn't find player: ${agent.playerId}`);
      }
      const conversationId = parseGameId('conversations', args.conversationId);
      const conversation = game.world.conversations.get(conversationId);
      if (!conversation) {
        throw new Error(`Couldn't find conversation: ${conversationId}`);
      }
      if (
        !agent.inProgressOperation ||
        agent.inProgressOperation.operationId !== args.operationId
      ) {
        console.debug(`Agent ${agentId} wasn't sending a message ${args.operationId}`);
        return null;
      }
      delete agent.inProgressOperation;
      if (!args.skipMessage) {
        conversationInputs.finishSendingMessage.handler(game, now, {
          playerId: agent.playerId,
          conversationId: args.conversationId,
          timestamp: args.timestamp,
        });
      }
      if (args.leaveConversation) {
        conversation.leave(game, now, player);
      }
      return null;
    },
  }),
  syncGovernanceAgents: inputHandler({
    args: {
      targetAgentCount: v.number(),
      universityId: v.optional(v.string()),
    },
    handler: (game, now, args) => {
      if (args.universityId === 'thu_town') return syncResidentAgents(game, now);
      const descriptions = getGovernanceNpcDescriptionsForUniversity(
        args.universityId ?? DEFAULT_UNIVERSITY_ID,
      );
      const agents = [...game.world.agents.values()];
      const agentsToSync = Math.min(args.targetAgentCount, descriptions.length, agents.length);
      const playablePositionKeys = new Set(
        getLargestWalkableComponent(game.worldMap).map((position) => `${position.x},${position.y}`),
      );
      const occupiedPositions = [...game.world.players.values()].map((player) => player.position);

      for (let i = 0; i < agentsToSync; i++) {
        const agent = agents[i];
        const player = game.world.players.get(agent.playerId);
        if (!player) {
          continue;
        }
        const description = descriptions[i % descriptions.length];
        const playerTileKey = `${Math.floor(player.position.x)},${Math.floor(player.position.y)}`;
        if (!playablePositionKeys.has(playerTileKey)) {
          const repairedPosition = chooseCampusSpawnPosition({
            map: game.worldMap,
            occupiedPositions: occupiedPositions.filter((position) => position !== player.position),
            random: () => 0,
          });
          if (repairedPosition) {
            player.position = repairedPosition;
            occupiedPositions.push(repairedPosition);
          }
          delete player.pathfinding;
          player.speed = 0;
        }

        game.playerDescriptions.set(
          agent.playerId,
          new PlayerDescription({
            playerId: agent.playerId,
            name: description.name,
            description: description.description,
            character: description.character,
            governanceRole: description.role,
            universityId: args.universityId ?? DEFAULT_UNIVERSITY_ID,
          }),
        );
        game.agentDescriptions.set(
          agent.id,
          new AgentDescription({
            agentId: agent.id,
            identity: description.identity,
            plan: description.plan,
          }),
        );
      }

      if (agentsToSync > 0) {
        game.descriptionsModified = true;
      }
      return { synced: agentsToSync };
    },
  }),
  summonCouncilSpeakers: inputHandler({
    args: {
      roles: v.array(v.string()),
      universityId: v.optional(v.string()),
      durationMs: v.optional(v.number()),
    },
    handler: (game, now, args) => {
      if (isGovernanceRetired()) return { summoned: 0, skipped: args.roles.length };
      const governanceNpcDescriptions = getGovernanceNpcDescriptionsForUniversity(
        args.universityId ?? DEFAULT_UNIVERSITY_ID,
      );
      const roles = [...new Set(args.roles)];
      const durationMs = Math.max(10_000, Math.min(args.durationMs ?? 90_000, 5 * 60_000));
      const spots = buildCouncilGatheringSpots(game.worldMap.width, game.worldMap.height);
      let summoned = 0;
      let skipped = 0;

      for (const role of roles) {
        const npc = governanceNpcDescriptions.find((description) => description.role === role);
        if (!npc) {
          skipped += 1;
          continue;
        }
        const playerEntry = [...game.world.agents.values()]
          .map((agent) => {
            const player = game.world.players.get(agent.playerId);
            const description = player && game.playerDescriptions.get(player.id);
            return { player, description };
          })
          .find(
            (entry) =>
              entry.player &&
              entry.description?.governanceRole === npc.role &&
              entry.description.universityId === (args.universityId ?? DEFAULT_UNIVERSITY_ID),
          );

        if (!playerEntry?.player) {
          skipped += 1;
          continue;
        }

        const destination = spots[summoned % spots.length];
        try {
          movePlayer(game, now, playerEntry.player, destination);
          playerEntry.player.activity = {
            description: 'In council',
            until: now + durationMs,
          };
          summoned += 1;
        } catch {
          skipped += 1;
        }
      }

      return { summoned, skipped };
    },
  }),
  createAgent: inputHandler({
    args: {
      descriptionIndex: v.number(),
      universityId: v.optional(v.string()),
    },
    handler: (game, now, args) => {
      if (args.universityId === 'thu_town') return syncResidentAgents(game, now);
      const descriptions = getGovernanceNpcDescriptionsForUniversity(
        args.universityId ?? DEFAULT_UNIVERSITY_ID,
      );
      const description = descriptions[args.descriptionIndex];
      const playerId = Player.join(
        game,
        now,
        description.name,
        description.character,
        description.description,
      );
      const agentId = game.allocId('agents');
      game.world.agents.set(
        agentId,
        new Agent({
          id: agentId,
          playerId: playerId,
          inProgressOperation: undefined,
          lastConversation: undefined,
          lastInviteAttempt: undefined,
          toRemember: undefined,
        }),
      );
      game.agentDescriptions.set(
        agentId,
        new AgentDescription({
          agentId: agentId,
          identity: description.identity,
          plan: description.plan,
        }),
      );
      return { agentId };
    },
  }),
};

function buildCouncilGatheringSpots(width: number, height: number) {
  const centerX = Math.floor(width / 2);
  const centerY = Math.floor(height / 2);
  return [
    { x: centerX, y: centerY - 1 },
    { x: centerX - 2, y: centerY - 1 },
    { x: centerX + 2, y: centerY - 1 },
    { x: centerX - 1, y: centerY + 1 },
    { x: centerX + 1, y: centerY + 1 },
    { x: centerX - 3, y: centerY + 1 },
    { x: centerX + 3, y: centerY + 1 },
    { x: centerX - 2, y: centerY + 3 },
    { x: centerX + 2, y: centerY + 3 },
  ];
}
