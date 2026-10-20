import { allocGameId, type GameId } from '../convex/aiTown/ids';
import { movePlayer, stopPlayer, type MovementContext } from '../convex/aiTown/movement';
import { Player } from '../convex/aiTown/player';
import { chooseCampusSpawnPosition } from '../convex/aiTown/spawn';
import { World } from '../convex/aiTown/world';
import type { WorldMap } from '../convex/aiTown/worldMap';
import type { Point } from '../convex/util/types';
import {
  isReactionKind,
  REACTION_COOLDOWN_MS,
  REACTION_DURATION_MS,
  type ReactionKind,
} from '../data/characterReactions';

// Reserved only in the browser. This ID is never submitted to a server input.
export const LOCAL_CAMPUS_PLAYER_ID = allocGameId('players', Number.MAX_SAFE_INTEGER);

export type LocalMoveResult = {
  movementRequestId: string;
  resolvedDestination?: Point;
};

export type LocalCampusMovement = {
  react: (kind: ReactionKind) => void;
  moveTo: (
    destination: Point | null,
    approachTargetPlayerId?: GameId<'players'>,
    ignoreNpcCollisions?: boolean,
  ) => LocalMoveResult;
};

/** A single student uses the same path and collision rules as the server engine. */
export class LocalCampusPlayer {
  readonly player = new Player({
    id: LOCAL_CAMPUS_PLAYER_ID,
    human: 'local',
    position: { x: 0, y: 0 },
    facing: { dx: 0, dy: 1 },
    speed: 0,
    lastInput: 0,
  });
  private clock = 0;
  private commandNumber = 0;
  private spawned = false;

  constructor(readonly worldMap: WorldMap) {}

  react(kind: ReactionKind, now = Date.now()): void {
    if (!isReactionKind(kind)) throw new Error('Invalid reaction.');
    if (this.player.reaction && now - this.player.reaction.startedAt < REACTION_COOLDOWN_MS) {
      throw new Error('Wait two seconds before reacting again.');
    }
    this.player.reaction = { kind, startedAt: now, expiresAt: now + REACTION_DURATION_MS };
  }

  attachWorld(serverWorld: World): World {
    if (serverWorld.players.has(LOCAL_CAMPUS_PLAYER_ID)) {
      throw new Error('The local character ID is already in use. Refresh the campus.');
    }
    if (!this.spawned) {
      const position = chooseCampusSpawnPosition({
        map: this.worldMap,
        occupiedPositions: [...serverWorld.players.values()].map((player) => player.position),
      });
      if (!position) throw new Error('No walkable campus entrance is available.');
      this.player.position = position;
      this.spawned = true;
    }
    // The server snapshot remains untouched. Only this local view contains the student.
    const world = new World(serverWorld.serialize());
    world.players.set(this.player.id, this.player);
    return world;
  }

  moveTo(
    world: World,
    destination: Point | null,
    approachTargetPlayerId?: GameId<'players'>,
    ignoreNpcCollisions?: boolean,
  ): LocalMoveResult {
    if (destination && (!Number.isFinite(destination.x) || !Number.isFinite(destination.y))) {
      throw new Error('Choose a valid map destination.');
    }
    if (
      approachTargetPlayerId &&
      ![...world.agents.values()].some(
        (agent) => agent.playerId === approachTargetPlayerId && world.players.has(agent.playerId),
      )
    ) {
      throw new Error('The selected NPC is no longer available.');
    }
    const movementRequestId = `local:${++this.commandNumber}`;
    this.player.lastMovementRequestId = movementRequestId;
    this.player.lastInput = this.clock;
    if (destination) {
      movePlayer(
        this.context(world),
        this.clock,
        this.player,
        destination,
        false,
        approachTargetPlayerId,
        ignoreNpcCollisions,
      );
      this.player.tickPathfinding({ ...this.context(world), numPathfinds: 0 }, this.clock);
    } else {
      stopPlayer(this.player);
    }
    return {
      movementRequestId,
      ...(this.player.pathfinding
        ? { resolvedDestination: this.player.pathfinding.destination }
        : {}),
    };
  }

  advance(world: World, elapsedMs: number): boolean {
    // Resuming a hidden tab must not jump through the map or expire a healthy route.
    this.clock += Math.min(50, Math.max(0, elapsedMs));
    if (!this.player.pathfinding) return false;
    const context = { ...this.context(world), numPathfinds: 0 };
    this.player.tickPathfinding(context, this.clock);
    this.player.tickPosition(context, this.clock);
    return true;
  }

  private context(world: World): MovementContext {
    return { world, worldMap: this.worldMap };
  }
}
