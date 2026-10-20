import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { Doc, Id } from '../../convex/_generated/dataModel';
import { PlayerDescription } from '../../convex/aiTown/playerDescription';
import { LocalCampusPlayer, type LocalCampusMovement } from '../localCampusPlayer';
import type { ServerGame } from './serverGame';

type LocalProfile = Pick<Doc<'studentProfiles'>, '_id' | 'nickname' | 'avatar'>;

export function useLocalCampusGame(
  serverGame: ServerGame | undefined,
  profile: LocalProfile | null | undefined,
  enabled: boolean,
  worldId?: Id<'worlds'>,
): ServerGame | undefined {
  const map = serverGame?.worldMap;
  const serverWorld = serverGame?.world;
  const serverDescriptions = serverGame?.playerDescriptions;
  const profileId = profile?._id;
  const nickname = profile?.nickname;
  const avatar = profile?.avatar;
  const controller = useMemo(
    () => (enabled && map && profileId ? new LocalCampusPlayer(map) : undefined),
    [enabled, map, profileId, worldId],
  );
  const [revision, setRevision] = useState(0);
  const world = useMemo(
    () => (controller && serverWorld ? controller.attachWorld(serverWorld) : undefined),
    [controller, serverWorld],
  );
  const worldRef = useRef(world);
  useLayoutEffect(() => {
    worldRef.current = world;
  }, [world]);

  const moveTo = useCallback<LocalCampusMovement['moveTo']>(
    (...args) => {
      if (!controller || !worldRef.current) throw new Error('Your character is not ready yet.');
      const result = controller.moveTo(worldRef.current, ...args);
      setRevision((value) => value + 1);
      return result;
    },
    [controller],
  );
  const react = useCallback<LocalCampusMovement['react']>(
    (kind) => {
      if (!controller) throw new Error('Your character is not ready yet.');
      controller.react(kind);
      setRevision((value) => value + 1);
    },
    [controller],
  );
  const localMovement = useMemo(() => ({ moveTo, react }), [moveTo, react]);

  useEffect(() => {
    if (!controller) return;
    let frame: number;
    let previousTime: number | undefined;
    const advance = (now: number) => {
      if (document.visibilityState === 'hidden') {
        previousTime = undefined;
      } else {
        const elapsed = previousTime === undefined ? 0 : now - previousTime;
        previousTime = now;
        if (worldRef.current && controller.advance(worldRef.current, elapsed)) {
          setRevision((value) => value + 1);
        }
      }
      frame = requestAnimationFrame(advance);
    };
    frame = requestAnimationFrame(advance);
    return () => cancelAnimationFrame(frame);
  }, [controller]);

  const descriptions = useMemo(() => {
    if (!serverDescriptions || !controller || !nickname || !avatar) return undefined;
    const entries = new Map(serverDescriptions);
    entries.set(
      controller.player.id,
      new PlayerDescription({
        playerId: controller.player.id,
        name: nickname,
        character: avatar,
        description: '',
      }),
    );
    return entries;
  }, [serverDescriptions, controller, nickname, avatar]);

  return useMemo(() => {
    if (!serverGame || !controller || !world || !descriptions) return serverGame;
    return {
      ...serverGame,
      world,
      playerDescriptions: descriptions,
      currentPlayerId: controller.player.id,
      localMovement,
    };
  }, [serverGame, controller, world, descriptions, localMovement, revision]);
}
