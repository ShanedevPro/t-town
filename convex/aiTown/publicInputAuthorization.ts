import { isReactionKind } from '../../data/characterReactions';

type PublicWorldPlayer = {
  id: string;
  human?: string;
  position: { x: number; y: number };
};

type PublicWorldConversation = {
  id: string;
  participants: Array<{ playerId: string }>;
};

type PublicWorld = {
  players: PublicWorldPlayer[];
  agents: Array<{ playerId: string }>;
  conversations: PublicWorldConversation[];
};

const publicInputNames = new Set(['moveTo', 'react']);
const publicMoveToKeys = new Set([
  'playerId',
  'destination',
  'approachTargetPlayerId',
  'ignoreNpcCollisions',
  'movementRequestId',
]);
const MAX_MOVEMENT_REQUEST_ID_LENGTH = 200;

export type PublicMoveToArgs = {
  playerId: string;
  destination: { x: number; y: number } | null;
  approachTargetPlayerId?: string;
  ignoreNpcCollisions?: boolean;
  movementRequestId?: string;
};

export function authorizeControlledPlayer({
  world,
  playerId,
  actorTokenIdentifier,
  allowSimulatedIdentity,
  crossPlayerMessage = 'You can only control your own player.',
}: {
  world: Pick<PublicWorld, 'players'>;
  playerId: string;
  actorTokenIdentifier: string | null;
  allowSimulatedIdentity: boolean;
  crossPlayerMessage?: string;
}) {
  const player = world.players.find((candidate) => candidate.id === playerId);
  if (!player?.human) {
    throw new Error('Invalid player.');
  }

  if (!actorTokenIdentifier) {
    if (!allowSimulatedIdentity) {
      throw new Error('Sign in before controlling a player.');
    }
  } else if (player.human !== actorTokenIdentifier) {
    throw new Error(crossPlayerMessage);
  }

  return {
    playerId: player.id,
    ownerTokenIdentifier: player.human,
  };
}

export function authorizeConversationMembership({
  world,
  playerId,
  conversationId,
}: {
  world: Pick<PublicWorld, 'conversations'>;
  playerId: string;
  conversationId: string;
}) {
  const conversation = world.conversations.find((candidate) => candidate.id === conversationId);
  if (
    !conversation ||
    !conversation.participants.some((participant) => participant.playerId === playerId)
  ) {
    throw new Error('You are not a member of this conversation.');
  }
  return conversation;
}

export function authorizePublicWorldInput({
  world,
  actorTokenIdentifier,
  allowSimulatedIdentity,
  name,
  args,
}: {
  world: PublicWorld;
  actorTokenIdentifier: string | null;
  allowSimulatedIdentity: boolean;
  name: string;
  args: unknown;
}) {
  if (!publicInputNames.has(name)) {
    throw new Error('This world input is not available to clients.');
  }
  if (name === 'react') {
    if (
      !isRecord(args) ||
      Object.keys(args).some((key) => key !== 'playerId' && key !== 'kind') ||
      typeof args.playerId !== 'string' ||
      !isReactionKind(args.kind)
    ) {
      throw new Error('Invalid reaction input.');
    }
    const controlledPlayer = authorizeControlledPlayer({
      world,
      playerId: args.playerId,
      actorTokenIdentifier,
      allowSimulatedIdentity,
    });
    return { ...controlledPlayer, inputArgs: { playerId: args.playerId, kind: args.kind } };
  }
  const inputArgs = normalizePublicMoveToArgs(args);

  const controlledPlayer = authorizeControlledPlayer({
    world,
    playerId: inputArgs.playerId,
    actorTokenIdentifier,
    allowSimulatedIdentity,
  });

  if (inputArgs.approachTargetPlayerId !== undefined) {
    const targetPlayer = world.players.find(
      (candidate) => candidate.id === inputArgs.approachTargetPlayerId,
    );
    const targetIsAgent = world.agents.some(
      (agent) => agent.playerId === inputArgs.approachTargetPlayerId,
    );
    if (!isFinitePoint(inputArgs.destination) || !targetPlayer || !targetIsAgent) {
      throw new Error('Invalid NPC approach input.');
    }
  }

  return { ...controlledPlayer, inputArgs };
}

export function normalizePublicMoveToArgs(args: unknown): PublicMoveToArgs {
  if (
    !isRecord(args) ||
    Object.keys(args).some((key) => !publicMoveToKeys.has(key)) ||
    typeof args.playerId !== 'string' ||
    !('destination' in args) ||
    (args.destination !== null && !isFinitePoint(args.destination)) ||
    (args.approachTargetPlayerId !== undefined &&
      typeof args.approachTargetPlayerId !== 'string') ||
    (args.ignoreNpcCollisions !== undefined && typeof args.ignoreNpcCollisions !== 'boolean') ||
    (args.movementRequestId !== undefined &&
      (typeof args.movementRequestId !== 'string' ||
        args.movementRequestId.length === 0 ||
        args.movementRequestId.length > MAX_MOVEMENT_REQUEST_ID_LENGTH))
  ) {
    throw new Error('Invalid player input.');
  }

  return {
    playerId: args.playerId,
    destination:
      args.destination === null ? null : { x: args.destination.x, y: args.destination.y },
    ...(args.approachTargetPlayerId !== undefined
      ? { approachTargetPlayerId: args.approachTargetPlayerId }
      : {}),
    ...(args.ignoreNpcCollisions !== undefined
      ? { ignoreNpcCollisions: args.ignoreNpcCollisions }
      : {}),
    ...(args.movementRequestId !== undefined ? { movementRequestId: args.movementRequestId } : {}),
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isFinitePoint(value: unknown): value is { x: number; y: number } {
  return (
    isRecord(value) &&
    Object.keys(value).length === 2 &&
    typeof value.x === 'number' &&
    typeof value.y === 'number' &&
    Number.isFinite(value.x) &&
    Number.isFinite(value.y)
  );
}

export function assertInputOwner(
  ownerTokenIdentifier: string | undefined,
  actorTokenIdentifier: string,
) {
  if (!ownerTokenIdentifier || ownerTokenIdentifier !== actorTokenIdentifier) {
    throw new Error('Input result is not available.');
  }
}
