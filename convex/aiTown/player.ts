import {
  type CharacterReaction,
  isReactionKind,
  REACTION_DURATION_MS,
  REACTION_COOLDOWN_MS,
} from '../../data/characterReactions';
import { acceptedStudentAppearanceIds, resolveCharacterKey } from '../../data/characterCatalog';
import { Infer, ObjectType, v } from 'convex/values';
import { Point, Vector, path, point, vector } from '../util/types';
import { GameId, parseGameId } from './ids';
import { playerId } from './ids';
import {
  PATHFINDING_TIMEOUT,
  PATHFINDING_BACKOFF,
  HUMAN_IDLE_TOO_LONG,
  MAX_HUMAN_PLAYERS,
  MAX_PATHFINDS_PER_STEP,
  COLLISION_THRESHOLD,
  CONVERSATION_DISTANCE,
} from '../constants';
import { distance, pointsEqual, pathPosition } from '../util/geometry';
import { Game } from './game';
import {
  stopPlayer,
  findRoute,
  findNpcApproachRoute,
  blocked,
  blockedWithPositions,
  movePlayer,
  npcPlayerIds,
  type MovementContext,
} from './movement';
import { inputHandler } from './inputHandler';
import { characters } from '../../data/characters';
import { PlayerDescription } from './playerDescription';
import { chooseCampusSpawnPosition } from './spawn';
import { WorldInputError } from './inputErrors';
import { isBrowserQaTokenIdentifier, isReleaseQaTokenIdentifier } from './browserQaIdentity';

const pathfinding = v.object({
  destination: point,
  approachTargetPlayerId: v.optional(playerId),
  ignoreNpcCollisions: v.optional(v.boolean()),
  started: v.number(),
  state: v.union(
    v.object({
      kind: v.literal('needsPath'),
    }),
    v.object({
      kind: v.literal('waiting'),
      until: v.number(),
    }),
    v.object({
      kind: v.literal('moving'),
      path,
    }),
  ),
});
export type Pathfinding = Infer<typeof pathfinding>;

export const activity = v.object({
  description: v.string(),
  emoji: v.optional(v.string()),
  until: v.number(),
});
export type Activity = Infer<typeof activity>;

export const characterReaction = v.object({
  kind: v.union(v.literal('love'), v.literal('happy'), v.literal('attention')),
  startedAt: v.number(),
  expiresAt: v.number(),
});

export const serializedPlayer = {
  id: playerId,
  human: v.optional(v.string()),
  pathfinding: v.optional(pathfinding),
  activity: v.optional(activity),
  reaction: v.optional(characterReaction),

  // The last time they did something.
  lastInput: v.number(),
  lastMovementRequestId: v.optional(v.string()),

  position: point,
  facing: vector,
  speed: v.number(),
};
export type SerializedPlayer = ObjectType<typeof serializedPlayer>;

export class Player {
  id: GameId<'players'>;
  human?: string;
  pathfinding?: Pathfinding;
  activity?: Activity;
  reaction?: CharacterReaction;

  lastInput: number;
  lastMovementRequestId?: string;

  position: Point;
  facing: Vector;
  speed: number;

  constructor(serialized: SerializedPlayer) {
    const {
      id,
      human,
      pathfinding,
      activity,
      lastInput,
      lastMovementRequestId,
      position,
      facing,
      speed,
    } = serialized;
    this.id = parseGameId('players', id);
    this.human = human;
    this.pathfinding = pathfinding;
    this.activity = activity;
    this.reaction = serialized.reaction;
    this.lastInput = lastInput;
    this.lastMovementRequestId = lastMovementRequestId;
    this.position = position;
    this.facing = facing;
    this.speed = speed;
  }

  tick(game: Game, now: number) {
    if (this.human && this.lastInput < now - HUMAN_IDLE_TOO_LONG) {
      this.leave(game, now);
    }
  }

  tickPathfinding(game: MovementContext & { numPathfinds: number }, now: number) {
    // There's nothing to do if we're not moving.
    const { pathfinding, position } = this;
    if (!pathfinding) {
      return;
    }

    const approachTarget = pathfinding.approachTargetPlayerId
      ? game.world.players.get(parseGameId('players', pathfinding.approachTargetPlayerId))
      : undefined;
    if (pathfinding.approachTargetPlayerId && !approachTarget) {
      stopPlayer(this);
      return;
    }

    // Stop pathfinding if we've reached our destination.
    if (pathfinding.state.kind === 'moving' && pointsEqual(pathfinding.destination, position)) {
      if (!approachTarget || distance(position, approachTarget.position) < CONVERSATION_DISTANCE) {
        stopPlayer(this);
        return;
      }
      // The NPC moved after this route was planned. Recompute from its current
      // authoritative position without asking the browser to submit a new input.
      pathfinding.state = { kind: 'needsPath' };
    }

    // `started` is refreshed whenever the player makes progress. This keeps
    // long, healthy routes alive while still stopping a route that has made no
    // progress for the infrastructure timeout window.
    if (pathfinding.started + PATHFINDING_TIMEOUT < now) {
      console.warn(`Timing out pathfinding for ${this.id}`);
      stopPlayer(this);
      return;
    }

    // Transition from "waiting" to "needsPath" if we're past the deadline.
    if (pathfinding.state.kind === 'waiting' && pathfinding.state.until < now) {
      pathfinding.state = { kind: 'needsPath' };
    }

    // Perform pathfinding if needed.
    if (pathfinding.state.kind === 'needsPath' && game.numPathfinds < MAX_PATHFINDS_PER_STEP) {
      game.numPathfinds++;
      if (game.numPathfinds === MAX_PATHFINDS_PER_STEP) {
        console.warn(`Reached max pathfinds for this step`);
      }
      let route;
      if (approachTarget) {
        const destinations = getNpcApproachGoals(game, approachTarget);
        if (destinations.length === 0) {
          stopPlayer(this);
          return;
        }
        const approachRoute = findNpcApproachRoute(
          game,
          now,
          this,
          destinations,
          npcPlayerIds(game),
        );
        route = approachRoute
          ? { path: approachRoute.path, newDestination: approachRoute.destination }
          : null;
      } else {
        route = findRoute(game, now, this, pathfinding.destination);
      }
      if (route === null) {
        const backoff = Math.random() * PATHFINDING_BACKOFF;
        console.debug(
          `Route to ${JSON.stringify(
            pathfinding.destination,
          )} is temporarily blocked; retrying in ${backoff}ms`,
        );
        pathfinding.state = {
          kind: 'waiting',
          until: now + backoff,
        };
      } else {
        if (route.newDestination && !pointsEqual(pathfinding.destination, route.newDestination)) {
          console.warn(
            `Updating destination from ${JSON.stringify(
              pathfinding.destination,
            )} to ${JSON.stringify(route.newDestination)}`,
          );
          pathfinding.destination = route.newDestination;
        }
        pathfinding.state = { kind: 'moving', path: route.path };
      }
    }
  }

  tickPosition(game: MovementContext, now: number) {
    // There's nothing to do if we're not moving.
    if (!this.pathfinding || this.pathfinding.state.kind !== 'moving') {
      this.speed = 0;
      return;
    }
    const approachTarget = this.pathfinding.approachTargetPlayerId
      ? game.world.players.get(parseGameId('players', this.pathfinding.approachTargetPlayerId))
      : undefined;
    if (
      approachTarget &&
      distance(this.position, approachTarget.position) < CONVERSATION_DISTANCE
    ) {
      stopPlayer(this);
      return;
    }

    // Compute a candidate new position and check if it collides
    // with anything.
    const candidate = pathPosition(this.pathfinding.state.path as any, now);
    if (!candidate) {
      console.warn(`Path out of range of ${now} for ${this.id}`);
      return;
    }
    const { position, facing, velocity } = candidate;
    const ignoredNpcPlayerIds =
      approachTarget || this.pathfinding.ignoreNpcCollisions ? npcPlayerIds(game) : [];
    const approachStopPosition = approachTarget
      ? firstSafeConversationPosition(this.position, position, approachTarget.position)
      : null;
    if (approachStopPosition) {
      const collisionReason = blocked(
        game,
        now,
        approachStopPosition,
        this.id,
        ignoredNpcPlayerIds,
      );
      if (collisionReason !== null) {
        const backoff = Math.random() * PATHFINDING_BACKOFF;
        console.warn(`Stopping path for ${this.id}, waiting for ${backoff}ms: ${collisionReason}`);
        this.pathfinding.state = {
          kind: 'waiting',
          until: now + backoff,
        };
        return;
      }
      this.position = approachStopPosition;
      this.facing = facing;
      stopPlayer(this);
      return;
    }
    const collisionReason = blocked(game, now, position, this.id, ignoredNpcPlayerIds);
    if (collisionReason !== null) {
      const backoff = Math.random() * PATHFINDING_BACKOFF;
      console.warn(`Stopping path for ${this.id}, waiting for ${backoff}ms: ${collisionReason}`);
      this.pathfinding.state = {
        kind: 'waiting',
        until: now + backoff,
      };
      return;
    }
    // Update the player's location.
    if (!pointsEqual(this.position, position)) {
      this.pathfinding.started = now;
    }
    this.position = position;
    this.facing = facing;
    if (approachTarget && distance(position, approachTarget.position) < CONVERSATION_DISTANCE) {
      stopPlayer(this);
      return;
    }
    this.speed = velocity;
  }

  static join(
    game: Game,
    now: number,
    name: string,
    character: string,
    description: string,
    tokenIdentifier?: string,
  ) {
    if (tokenIdentifier) {
      let numHumans = 0;
      for (const player of game.world.players.values()) {
        if (player.human) {
          numHumans++;
        }
        if (player.human === tokenIdentifier) {
          throw new WorldInputError('ALREADY_JOINED', 'You are already in this game.');
        }
      }
      if (numHumans >= MAX_HUMAN_PLAYERS) {
        throw new WorldInputError(
          'WORLD_FULL',
          `Only ${MAX_HUMAN_PLAYERS} human players allowed at once.`,
        );
      }
    }
    const position = chooseCampusSpawnPosition({
      map: game.worldMap,
      occupiedPositions: [...game.world.players.values()].map((player) => player.position),
    });
    if (!position) {
      throw new WorldInputError('WORLD_NO_SPAWN', 'Failed to find a free position.');
    }
    const facingOptions = [
      { dx: 1, dy: 0 },
      { dx: -1, dy: 0 },
      { dx: 0, dy: 1 },
      { dx: 0, dy: -1 },
    ];
    const facing = facingOptions[Math.floor(Math.random() * facingOptions.length)];
    if (!characters.find((c) => c.name === resolveCharacterKey(character))) {
      throw new Error(`Invalid character: ${character}`);
    }
    const playerId = game.allocId('players');
    game.world.players.set(
      playerId,
      new Player({
        id: playerId,
        human: tokenIdentifier,
        lastInput: now,
        position,
        facing,
        speed: 0,
      }),
    );
    game.playerDescriptions.set(
      playerId,
      new PlayerDescription({
        playerId,
        character,
        description,
        name,
      }),
    );
    game.descriptionsModified = true;
    return playerId;
  }

  leave(game: Game, now: number) {
    // Stop our conversation if we're leaving the game.
    const conversation = [...game.world.conversations.values()].find((c) =>
      c.participants.has(this.id),
    );
    if (conversation) {
      conversation.stop(game, now);
    }
    game.world.players.delete(this.id);
  }

  serialize(): SerializedPlayer {
    const {
      id,
      human,
      pathfinding,
      activity,
      lastInput,
      lastMovementRequestId,
      position,
      facing,
      speed,
    } = this;
    return {
      id,
      human,
      pathfinding,
      activity,
      reaction: this.reaction,
      lastInput,
      lastMovementRequestId,
      position,
      facing,
      speed,
    };
  }
}

export const playerInputs = {
  react: inputHandler({
    args: {
      playerId,
      kind: v.union(v.literal('love'), v.literal('happy'), v.literal('attention')),
    },
    handler: (game, now, args) => {
      const player = game.world.players.get(parseGameId('players', args.playerId));
      if (!player?.human || !isReactionKind(args.kind)) throw new Error('Invalid reaction.');
      if (player.reaction && now - player.reaction.startedAt < REACTION_COOLDOWN_MS) {
        throw new Error('Wait a moment before reacting again.');
      }
      player.reaction = { kind: args.kind, startedAt: now, expiresAt: now + REACTION_DURATION_MS };
      player.lastInput = now;
      return null;
    },
  }),
  // Internal only: joining with a saved profile refreshes an already-connected player's look.
  setPlayerAppearance: inputHandler({
    args: { playerId, tokenIdentifier: v.string(), character: v.string() },
    handler: (game, _now, args) => {
      const player = game.world.players.get(parseGameId('players', args.playerId));
      if (
        !player?.human ||
        player.human !== args.tokenIdentifier ||
        !acceptedStudentAppearanceIds.includes(args.character)
      ) {
        throw new Error('Invalid appearance update.');
      }
      const description = game.playerDescriptions.get(player.id);
      if (!description) throw new Error('Missing player description.');
      description.character = args.character;
      game.descriptionsModified = true;
      return null;
    },
  }),
  join: inputHandler({
    args: {
      name: v.string(),
      character: v.string(),
      description: v.string(),
      tokenIdentifier: v.optional(v.string()),
    },
    handler: (game, now, args) => {
      Player.join(game, now, args.name, args.character, args.description, args.tokenIdentifier);
      return null;
    },
  }),
  leave: inputHandler({
    args: { playerId },
    handler: (game, now, args) => {
      const playerId = parseGameId('players', args.playerId);
      const player = game.world.players.get(playerId);
      if (!player) {
        throw new Error(`Invalid player ID ${playerId}`);
      }
      player.leave(game, now);
      return null;
    },
  }),
  cleanupBrowserQaPlayers: inputHandler({
    args: {
      requestId: v.string(),
      tokenIdentifier: v.string(),
    },
    handler: (game, now, args) => {
      if (
        !isBrowserQaTokenIdentifier(args.tokenIdentifier) &&
        !isReleaseQaTokenIdentifier(args.tokenIdentifier)
      ) {
        throw new Error('Invalid browser QA identity.');
      }
      const qaPlayers = [...game.world.players.values()].filter(
        (player) => player.human === args.tokenIdentifier,
      );
      for (const player of qaPlayers) {
        player.leave(game, now);
      }
      return { removed: qaPlayers.length };
    },
  }),
  touchPresence: inputHandler({
    args: { playerId },
    handler: (game, now, args) => {
      const playerId = parseGameId('players', args.playerId);
      const player = game.world.players.get(playerId);
      if (!player?.human) {
        throw new Error('Presence can only be refreshed for a human player.');
      }
      player.lastInput = now;
      return null;
    },
  }),
  moveTo: inputHandler({
    args: {
      playerId,
      destination: v.union(point, v.null()),
      approachTargetPlayerId: v.optional(playerId),
      ignoreNpcCollisions: v.optional(v.boolean()),
      movementRequestId: v.optional(v.string()),
    },
    handler: (game, now, args) => {
      const playerId = parseGameId('players', args.playerId);
      const player = game.world.players.get(playerId);
      if (!player) {
        throw new Error(`Invalid player ID ${playerId}`);
      }
      player.lastInput = now;
      if (args.movementRequestId) {
        if (args.movementRequestId.length > 200) {
          throw new Error('Invalid movement request ID.');
        }
        player.lastMovementRequestId = args.movementRequestId;
      }
      let resolvedDestination: Point | undefined;
      if (args.destination) {
        const approachTargetPlayerId = args.approachTargetPlayerId
          ? parseGameId('players', args.approachTargetPlayerId)
          : undefined;
        if (
          approachTargetPlayerId &&
          ![...game.world.agents.values()].some(
            (agent) => agent.playerId === approachTargetPlayerId,
          )
        ) {
          throw new Error('The approach target must be an active NPC.');
        }
        const approachTarget = approachTargetPlayerId
          ? game.world.players.get(approachTargetPlayerId)
          : undefined;
        if (approachTargetPlayerId && !approachTarget) {
          throw new Error('The approach target must be an active NPC.');
        }
        const destination = approachTarget
          ? getNpcApproachGoals(game, approachTarget).sort(
              (a, b) => distance(a, player.position) - distance(b, player.position),
            )[0]
          : args.destination;
        if (!destination) {
          throw new WorldInputError(
            'NPC_APPROACH_UNREACHABLE',
            'No reachable place is available beside this NPC.',
          );
        }
        movePlayer(
          game,
          now,
          player,
          destination,
          false,
          approachTargetPlayerId,
          args.ignoreNpcCollisions,
        );
        resolvedDestination = destination;
      } else {
        stopPlayer(player);
      }
      return resolvedDestination
        ? { movementRequestId: args.movementRequestId, resolvedDestination }
        : { movementRequestId: args.movementRequestId };
    },
  }),
};

function getNpcApproachGoals(game: MovementContext, target: Player) {
  const targetTile = {
    x: Math.floor(target.position.x),
    y: Math.floor(target.position.y),
  };
  return [
    { x: targetTile.x + 1, y: targetTile.y },
    { x: targetTile.x - 1, y: targetTile.y },
    { x: targetTile.x, y: targetTile.y + 1 },
    { x: targetTile.x, y: targetTile.y - 1 },
  ].filter(
    (candidate) =>
      distance(candidate, target.position) < CONVERSATION_DISTANCE &&
      blockedWithPositions(candidate, [], game.worldMap) === null,
  );
}

function firstSafeConversationPosition(start: Point, end: Point, target: Point): Point | null {
  // The route intentionally treats the selected NPC as traversable: an NPC can
  // stand between integer grid points, leaving no grid destination in the
  // narrow collision-safe conversation ring. Stop midway through that ring so
  // one NPC movement tick or one client subscription update cannot move the
  // target back outside the conversation boundary before chat creation runs.
  const safeDistance = (COLLISION_THRESHOLD + CONVERSATION_DISTANCE) / 2;
  const endDistance = distance(end, target);
  if (endDistance < CONVERSATION_DISTANCE && endDistance >= safeDistance) {
    return end;
  }

  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const segmentLengthSquared = dx * dx + dy * dy;
  if (segmentLengthSquared === 0) {
    return null;
  }
  const fromTargetX = start.x - target.x;
  const fromTargetY = start.y - target.y;
  const b = 2 * (fromTargetX * dx + fromTargetY * dy);
  const c = fromTargetX * fromTargetX + fromTargetY * fromTargetY - safeDistance * safeDistance;
  const discriminant = b * b - 4 * segmentLengthSquared * c;
  if (discriminant < 0) {
    return null;
  }
  const root = Math.sqrt(discriminant);
  const intersections = [
    (-b - root) / (2 * segmentLengthSquared),
    (-b + root) / (2 * segmentLengthSquared),
  ].filter((value) => value >= 0 && value <= 1);
  if (intersections.length === 0) {
    return null;
  }
  const progress = Math.min(...intersections);
  return {
    x: start.x + dx * progress,
    y: start.y + dy * progress,
  };
}
