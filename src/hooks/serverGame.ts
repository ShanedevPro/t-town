import { GameId } from '../../convex/aiTown/ids.ts';
import { AgentDescription } from '../../convex/aiTown/agentDescription.ts';
import { PlayerDescription } from '../../convex/aiTown/playerDescription.ts';
import { World } from '../../convex/aiTown/world.ts';
import { WorldMap } from '../../convex/aiTown/worldMap.ts';
import { Id } from '../../convex/_generated/dataModel';
import { useMemo } from 'react';
import { useQuery } from 'convex/react';
import { api } from '../../convex/_generated/api';
import { parseMap } from '../../convex/util/object.ts';
import type { CampusIdentityArgs } from '../../convex/campus/identity.ts';
import type { PublicCampusId } from '../publicVisitor/types.ts';
import type { LocalCampusMovement } from '../localCampusPlayer';

export type ServerGame = {
  world: World;
  playerDescriptions: Map<GameId<'players'>, PlayerDescription>;
  agentDescriptions: Map<GameId<'agents'>, AgentDescription>;
  worldMap: WorldMap;
  currentPlayerId?: GameId<'players'>;
  localMovement?: LocalCampusMovement;
};

// TODO: This hook reparses the game state (even if we're not rerunning the query)
// when used in multiple components. Move this to a context to only parse it once.
export function useServerGame(
  worldId: Id<'worlds'> | undefined,
  identityArgs: CampusIdentityArgs = {},
): ServerGame | undefined {
  return useServerGameState(worldId, identityArgs).game;
}

export function useServerGameState(
  worldId: Id<'worlds'> | undefined,
  identityArgs: CampusIdentityArgs = {},
) {
  const worldState = useQuery(
    api.world.worldState,
    worldId ? { worldId, ...identityArgs } : 'skip',
  );
  const descriptions = useQuery(
    api.world.gameDescriptions,
    worldId ? { worldId, ...identityArgs } : 'skip',
  );
  const staticGame = useMemo(
    () =>
      descriptions
        ? {
            agentDescriptions: parseMap(
              descriptions.agentDescriptions,
              AgentDescription,
              (p) => p.agentId,
            ),
            playerDescriptions: parseMap(
              descriptions.playerDescriptions,
              PlayerDescription,
              (p) => p.playerId,
            ),
            worldMap: new WorldMap(descriptions.worldMap),
          }
        : undefined,
    [descriptions],
  );
  const game = useMemo(() => {
    if (!worldState || !staticGame) return undefined;
    return {
      ...staticGame,
      world: new World(worldState.world),
      currentPlayerId: (worldState.currentPlayerId as GameId<'players'> | null) ?? undefined,
    };
  }, [worldState, staticGame]);
  return { game, worldState };
}

export function useVisitorServerGameState(
  worldId: Id<'worlds'> | undefined,
  identityArgs: CampusIdentityArgs = {},
) {
  const worldState = useQuery(
    api.world.visitorWorldState,
    worldId ? { worldId, ...identityArgs } : 'skip',
  );
  const descriptions = useQuery(
    api.world.visitorGameDescriptions,
    worldId ? { worldId, ...identityArgs } : 'skip',
  );
  const game = useMemo(() => {
    if (!worldState || !descriptions) {
      return undefined;
    }
    return {
      world: new World(worldState.world),
      agentDescriptions: parseMap(
        descriptions.agentDescriptions,
        AgentDescription,
        (description) => description.agentId,
      ),
      playerDescriptions: parseMap(
        descriptions.playerDescriptions,
        PlayerDescription,
        (description) => description.playerId,
      ),
      worldMap: new WorldMap(descriptions.worldMap),
      currentPlayerId: undefined,
    } satisfies ServerGame;
  }, [worldState, descriptions]);
  return { game, worldState };
}

export function usePublicServerGameState(campusId: PublicCampusId | undefined) {
  const worldState = useQuery(api.world.publicWorldState, campusId ? { campusId } : 'skip');
  const descriptions = useQuery(api.world.publicGameDescriptions, campusId ? { campusId } : 'skip');
  const game = useMemo(() => {
    if (!worldState || !descriptions) {
      return undefined;
    }
    return {
      world: new World(worldState.world),
      agentDescriptions: parseMap(
        descriptions.agentDescriptions,
        AgentDescription,
        (description) => description.agentId,
      ),
      playerDescriptions: parseMap(
        descriptions.playerDescriptions,
        PlayerDescription,
        (description) => description.playerId,
      ),
      worldMap: new WorldMap(descriptions.worldMap),
      currentPlayerId: undefined,
    } satisfies ServerGame;
  }, [worldState, descriptions]);
  return { game, worldState };
}
