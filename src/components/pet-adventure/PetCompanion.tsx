import { Container, Sprite, Text, useTick } from '@pixi/react';
import * as PIXI from 'pixi.js';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  advancePetTrail,
  initialPetTrail,
  type PetTrail,
  type PetWalkMap,
} from '../../petFollower';
import { useHistoricalValue } from '../../hooks/useHistoricalValue';
import { locationFields, playerLocation, type Location } from '../../../convex/aiTown/location';
import type { Player } from '../../../convex/aiTown/player';
import { PET_METRO_APPROACH_CELLS } from '../../../data/petAdventure/game';
import { usePointerTap } from '../pointerTap';
import {
  PET_DIRECTIONS,
  PET_FRAME_SIZE,
  PET_FOOT_BASELINE,
  PET_GROUND_OFFSET,
  advancePetWalkPhase,
  petAnimationPath,
  type PetDirection,
} from '../../../data/petAdventure/animation';

type Direction = PetDirection;
const sheets = new Map<string, Promise<Map<string, PIXI.Texture>>>();
function loadPetFrames(species: string) {
  let cached = sheets.get(species);
  if (!cached) {
    cached = Promise.all(
      ['idle', 'walk'].flatMap((mode) =>
        PET_DIRECTIONS.flatMap((direction) =>
          [0, 1, 2, 3].map(async (frame) => {
            const key = `${mode}/${direction}/${frame}`;
            const texture = await PIXI.Assets.load<PIXI.Texture>(
              petAnimationPath(species, mode as 'idle' | 'walk', direction, frame),
            );
            texture.baseTexture.scaleMode = PIXI.SCALE_MODES.NEAREST;
            return [key, texture] as const;
          }),
        ),
      ),
    )
      .then((entries) => new Map(entries))
      .catch((error) => {
        sheets.delete(species);
        throw error;
      });
    sheets.set(species, cached);
  }
  return cached;
}

/** Follow the same historical owner position as Player, never the next server snapshot. */
export function PetCompanion({
  species,
  name,
  departing = false,
  greeting = false,
  player,
  tileDim,
  worldMap,
  historicalTime,
  locationHistory,
  onClick,
  onDepartureComplete,
}: {
  species: string;
  name: string;
  departing?: boolean;
  greeting?: boolean;
  player: Player;
  tileDim: number;
  worldMap: PetWalkMap;
  historicalTime?: number;
  locationHistory?: ArrayBuffer;
  onClick?: () => void;
  onDepartureComplete?: () => void;
}) {
  const location = useHistoricalValue<Location>(
    locationFields,
    historicalTime,
    playerLocation(player),
    locationHistory,
  );
  const owner = { x: location?.x ?? player.position.x, y: location?.y ?? player.position.y };
  const trail = useRef<PetTrail>();
  if (!trail.current)
    trail.current = initialPetTrail(
      owner,
      { x: location?.dx ?? player.facing.dx, y: location?.dy ?? player.facing.dy },
      worldMap,
    );
  const container = useRef<PIXI.Container>(null);
  const sprite = useRef<PIXI.Sprite>(null);
  const [frames, setFrames] = useState<Map<string, PIXI.Texture>>();
  const motion = useRef({ phase: 0, time: 0 });
  const reducedMotion = useRef(false);
  const tap = usePointerTap();
  const departureTime = useRef(0);
  const departureComplete = useRef(false);
  const labelStyle = useMemo(
    () =>
      new PIXI.TextStyle({
        fontFamily: 'monospace',
        fontSize: 9,
        fontWeight: 'bold',
        fill: '#fff9dc',
        stroke: '#24140d',
        strokeThickness: 3,
      }),
    [],
  );
  useEffect(() => {
    let active = true;
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => {
      reducedMotion.current = preference.matches;
    };
    update();
    preference.addEventListener('change', update);
    const load = () => {
      void loadPetFrames(species)
        .then((value) => {
          if (active) setFrames(value);
        })
        .catch(() => {
          // Keep the last valid texture; retry when connectivity returns.
        });
    };
    load();
    window.addEventListener('online', load);
    return () => {
      active = false;
      preference.removeEventListener('change', update);
      window.removeEventListener('online', load);
    };
  }, [species]);
  useTick((delta) => {
    const previous = trail.current!;
    const pose = advancePetTrail(
      previous,
      departing ? PET_METRO_APPROACH_CELLS[2] : owner,
      worldMap,
      delta / 60,
      departing ? 0 : 0.85,
    );
    const entrance = PET_METRO_APPROACH_CELLS[2];
    const arrived = Math.hypot(pose.position.x - entrance.x, pose.position.y - entrance.y) < 0.05;
    departureTime.current =
      departing && arrived ? departureTime.current + Math.min(delta / 60, 0.1) : 0;
    if (!departing) departureComplete.current = false;
    if (departing && departureTime.current >= 0.6 && !departureComplete.current) {
      departureComplete.current = true;
      onDepartureComplete?.();
    }
    trail.current = pose;
    const direction: Direction =
      Math.abs(pose.facing.x) > Math.abs(pose.facing.y)
        ? pose.facing.x < 0
          ? 'left'
          : 'right'
        : pose.facing.y < 0
          ? 'back'
          : 'front';
    const distance = Math.hypot(
      pose.position.x - previous.position.x,
      pose.position.y - previous.position.y,
    );
    // Keep stride phase through turns and brief pauses. Restarting it on every
    // idle/walk transition can prevent the other leg poses from ever playing.
    motion.current.phase = advancePetWalkPhase(
      motion.current.phase,
      distance,
      Math.min(delta / 60, 0.1),
    );
    motion.current.time += Math.min(delta / 60, 0.1);
    const frame = reducedMotion.current ? 0 : pose.moving ? Math.floor(motion.current.phase) : 0;
    const texture = frames?.get(`${pose.moving ? 'walk' : 'idle'}/${direction}/${frame}`);
    if (sprite.current && texture) sprite.current.texture = texture;
    if (container.current) {
      container.current.alpha =
        departing && !reducedMotion.current ? Math.max(0, 1 - departureTime.current / 0.6) : 1;
      container.current.position.set(
        (pose.position.x + 0.5) * tileDim,
        (pose.position.y + 0.5) * tileDim,
      );
      // The entrance is one opaque sprite. Entry walks up its foreground stairs,
      // so it must not disappear behind the entire station at the shared baseline.
      container.current.zIndex =
        (departing ? Math.max(pose.position.y + 0.5, entrance.y + 0.6) : pose.position.y + 0.5) *
          tileDim +
        PET_GROUND_OFFSET;
    }
    if (sprite.current)
      sprite.current.y =
        PET_GROUND_OFFSET +
        (greeting && !reducedMotion.current
          ? -Math.abs(Math.sin(motion.current.time * 5)) * tileDim * 0.08
          : 0);
  });
  return (
    <Container
      ref={container}
      name="pet-companion"
      eventMode="static"
      cursor="pointer"
      pointerdown={tap.down}
      pointermove={tap.move}
      pointerup={(event: PIXI.FederatedPointerEvent) => {
        if (tap.up(event)) onClick?.();
      }}
      pointerupoutside={tap.cancel}
      pointercancel={tap.cancel}
    >
      <Sprite
        ref={sprite}
        texture={frames?.get('idle/front/0') ?? PIXI.Texture.EMPTY}
        width={tileDim * 1.1}
        height={tileDim * 1.1}
        y={PET_GROUND_OFFSET}
        anchor={[0.5, PET_FOOT_BASELINE / PET_FRAME_SIZE]}
      />
      <Text
        text={name}
        y={PET_GROUND_OFFSET - tileDim * 1.05}
        anchor={[0.5, 1]}
        style={labelStyle}
      />
    </Container>
  );
}
