import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Stage, useApp, useTick } from '@pixi/react';
import * as PIXI from 'pixi.js';
import type { Viewport } from 'pixi-viewport';
import { ConvexProvider, ConvexReactClient } from 'convex/react';
import type { Id } from '../convex/_generated/dataModel';
import { Agent } from '../convex/aiTown/agent';
import { useCampusAtmosphere } from './components/game-shell/useCampusAtmosphere';
import { World } from '../convex/aiTown/world';
import { WorldMap } from '../convex/aiTown/worldMap';
import { PlayerDescription } from '../convex/aiTown/playerDescription';
import { allocGameId } from '../convex/aiTown/ids';
import { blocked } from '../convex/aiTown/movement';
import { toSerializedCampusWorldMap } from '../convex/campus/worldMaps';
import { styleBCharacters } from '../data/styleBCharacters';
import { LocalCampusPlayer } from './localCampusPlayer';
import type { ServerGame } from './hooks/serverGame';
import PixiGame from './components/PixiGame';
import { getCampusNightArtwork } from './components/game-shell/campusNightArtwork';
import {
  getAtmospherePhaseForMinute,
  getStreetlightIntensityForMinute,
} from './components/game-shell/atmosphere';
import './i18n';
import './night-preview.css';

// This client supplies context only. Every movement uses LocalCampusPlayer;
// the preview makes no backend queries and never joins or changes a real world.
const convex = new ConvexReactClient(window.location.origin);
const worldMap = new WorldMap(toSerializedCampusWorldMap('thu_town'));
const students = styleBCharacters.filter((c) => c.kind === 'student');
const npcs = styleBCharacters.filter((c) => c.kind === 'npc');
const walkable = (x: number, y: number) =>
  x >= 0 &&
  y >= 0 &&
  x < worldMap.width &&
  y < worldMap.height &&
  worldMap.objectTiles.every((layer) => layer[x]?.[y] === -1);
function nearby(x: number, y: number) {
  let best = { x: 20, y: 38 },
    distance = Infinity;
  for (let tx = 0; tx < worldMap.width; tx++)
    for (let ty = 0; ty < worldMap.height; ty++) {
      const d = (tx - x) ** 2 + (ty - y) ** 2;
      if (walkable(tx, ty) && d < distance) {
        best = { x: tx, y: ty };
        distance = d;
      }
    }
  return best;
}
function makePreview() {
  const points = [
    [17, 11],
    [25, 11],
    [12, 17],
    [28, 18],
    [29, 29],
    [10, 25],
    [17, 31],
    [27, 34],
    [8, 35],
  ];
  const base = new World({
    nextId: 20,
    conversations: [],
    agents: [],
    players: points.map(([x, y], index) => ({
      id: allocGameId('players', index + 1),
      position: nearby(x, y),
      facing: { dx: 0, dy: 1 },
      speed: 0,
      lastInput: 0,
    })),
  });
  for (const [index, player] of [...base.players.values()].entries()) {
    const agent = new Agent({ id: allocGameId('agents', index + 1), playerId: player.id });
    base.agents.set(agent.id, agent);
  }
  const local = new LocalCampusPlayer(worldMap);
  const world = local.attachWorld(base);
  // A repeatable starting point for visual review; production spawn rules are unchanged.
  local.player.position = nearby(20, 31);
  const descriptions = new Map(
    [...base.players.values()].map((player, index) => [
      player.id,
      new PlayerDescription({
        playerId: player.id,
        name: npcs[index].label,
        description: 'Local artwork preview',
        character: npcs[index].name,
      }),
    ]),
  );
  return { local, world, descriptions };
}

type PreviewStats = {
  position: { x: number; y: number };
  moving: boolean;
  walkable: boolean;
  nightAlpha: number;
  nightLoaded: boolean;
  legacyLamps: boolean;
  scaleMode?: number;
  zoom: number;
  characters: number;
  nextStepScreen: { x: number; y: number };
  nextStepTile: { x: number; y: number };
  nextStepKey: string;
  artworkEventMode?: string;
};
declare global {
  interface Window {
    __nightPreview?: PreviewStats;
  }
}

function Inspector({ game, collisions }: { game: ServerGame; collisions: boolean }) {
  const app = useApp();
  const overlay = useRef<PIXI.Graphics>();
  useEffect(
    () => () => {
      overlay.current?.destroy();
      overlay.current = undefined;
    },
    [],
  );
  useTick(() => {
    const viewport = app.stage.children.find((child) => 'toWorld' in child) as Viewport | undefined;
    if (!viewport) return;
    if (collisions && !overlay.current) {
      const grid = new PIXI.Graphics();
      grid.eventMode = 'none';
      grid.beginFill(0xf25f5c, 0.28);
      for (let x = 0; x < worldMap.width; x++)
        for (let y = 0; y < worldMap.height; y++) {
          if (!walkable(x, y)) grid.drawRect(x * 32, y * 32, 32, 32);
        }
      grid.endFill();
      viewport.addChild(grid);
      overlay.current = grid;
    }
    if (overlay.current) overlay.current.visible = collisions;
    const night = viewport.getChildByName('campus-night-artwork') as PIXI.Sprite | undefined;
    const player = game.world.players.get(game.currentPlayerId!)!;
    const steps = [
      [-1, 0, 'ArrowLeft'],
      [0, -1, 'ArrowUp'],
      [1, 0, 'ArrowRight'],
      [0, 1, 'ArrowDown'],
    ] as const;
    const step = steps.find(
      ([dx, dy]) =>
        !blocked(
          { world: game.world, worldMap },
          0,
          { x: Math.round(player.position.x) + dx, y: Math.round(player.position.y) + dy },
          player.id,
        ),
    );
    const next = {
      x: Math.round(player.position.x) + (step?.[0] ?? 0),
      y: Math.round(player.position.y) + (step?.[1] ?? 0),
    };
    const point = viewport.toScreen(next.x * 32 + 16, next.y * 32 + 16);
    window.__nightPreview = {
      position: { ...player.position },
      moving: !!player.pathfinding,
      walkable: walkable(Math.round(player.position.x), Math.round(player.position.y)),
      nightAlpha: night?.alpha ?? 0,
      nightLoaded: !!night,
      legacyLamps: !!viewport.getChildByName('campus-streetlights'),
      scaleMode: night?.texture.baseTexture.scaleMode,
      zoom: viewport.scale.x,
      characters: game.world.players.size,
      nextStepScreen: { x: point.x, y: point.y },
      nextStepTile: next,
      nextStepKey: step?.[2] ?? 'ArrowLeft',
      artworkEventMode: night?.eventMode,
    };
  });
  return null;
}

function Preview() {
  const model = useMemo(makePreview, []);
  const atmosphere = useCampusAtmosphere('true');
  const [previewMinute, setMinute] = useState<number | null>(null);
  const minute = previewMinute ?? atmosphere.clock.minuteOfDay;
  const [look, setLook] = useState(students[0].name);
  const [collisions, setCollisions] = useState(false);
  const [follow, setFollow] = useState(false);
  const [frame, setFrame] = useState(0);
  const [size, setSize] = useState({ width: 1100, height: 700 });
  const host = useRef<HTMLDivElement>(null);
  const intensity =
    previewMinute === null
      ? atmosphere.streetlightIntensity
      : getStreetlightIntensityForMinute(minute);
  const move = useCallback(
    (x: number, y: number) => {
      model.local.moveTo(model.world, nearby(x, y));
      setFrame((n) => n + 1);
    },
    [model],
  );
  useEffect(() => {
    if (!host.current) return;
    const observer = new ResizeObserver(([entry]) =>
      setSize({
        width: Math.floor(entry.contentRect.width),
        height: Math.floor(entry.contentRect.height),
      }),
    );
    observer.observe(host.current);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    let raf = 0,
      previous = performance.now();
    const animate = (now: number) => {
      if (!document.hidden && model.local.advance(model.world, now - previous))
        setFrame((n) => n + 1);
      previous = now;
      raf = requestAnimationFrame(animate);
    };
    raf = requestAnimationFrame(animate);
    return () => cancelAnimationFrame(raf);
  }, [model]);
  useEffect(() => {
    const handle = (event: KeyboardEvent) => {
      if ((event.target as HTMLElement)?.matches('input, select, textarea')) return;
      const delta: Record<string, [number, number]> = {
        ArrowUp: [0, -1],
        ArrowDown: [0, 1],
        ArrowLeft: [-1, 0],
        ArrowRight: [1, 0],
      };
      if (!delta[event.key]) return;
      event.preventDefault();
      const [dx, dy] = delta[event.key];
      const p = model.local.player.position;
      move(Math.round(p.x) + dx, Math.round(p.y) + dy);
    };
    window.addEventListener('keydown', handle);
    return () => window.removeEventListener('keydown', handle);
  }, [model, move]);
  const descriptions = new Map(model.descriptions);
  descriptions.set(
    model.local.player.id,
    new PlayerDescription({
      playerId: model.local.player.id,
      name: 'You',
      description: 'Local preview student',
      character: look,
    }),
  );
  const game: ServerGame = {
    world: model.world,
    worldMap,
    playerDescriptions: descriptions,
    agentDescriptions: new Map(),
    currentPlayerId: model.local.player.id,
    localMovement: {
      moveTo: (destination) => model.local.moveTo(model.world, destination),
      react: () => undefined,
    },
  };
  const timeLabel = `${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`;
  const position = model.local.player.position;
  return (
    <main className="night-preview">
      <header>
        <div>
          <p className="eyebrow">T-TOWN · LOCAL PREVIEW</p>
          <h1>A warmer campus night.</h1>
          <p>THU · 08:00 day / 20:00 night (UTC+8). Direct switching, no fade.</p>
        </div>
        <span className="time">
          {timeLabel} ·{' '}
          {previewMinute === null ? atmosphere.phase : getAtmospherePhaseForMinute(minute)}
        </span>
      </header>
      <section className="controls" aria-label="Preview controls">
        <div className="time-buttons">
          {[
            ['Day', 'day'],
            ['Night', 'night'],
            ['Auto', 'auto'],
          ].map(([label, value]) => (
            <button
              key={label}
              onClick={() => {
                setMinute(null);
                atmosphere.setMode(value as 'day' | 'night' | 'auto');
              }}
              aria-pressed={previewMinute === null && atmosphere.mode === value}
            >
              {label}
            </button>
          ))}
        </div>
        <label>
          Campus time{' '}
          <input
            aria-label="Campus time"
            type="range"
            min="0"
            max="1439"
            step="1"
            value={minute}
            onChange={(event) => setMinute(Number(event.target.value))}
          />
        </label>
        <label>
          Your look{' '}
          <select value={look} onChange={(event) => setLook(event.target.value)}>
            {students.map((c) => (
              <option key={c.name} value={c.name}>
                {c.label}
              </option>
            ))}
          </select>
        </label>
        <button onClick={() => setFollow(!follow)} aria-pressed={follow}>
          {follow ? 'Show overview' : 'Follow student'}
        </button>
      </section>
      <div
        ref={host}
        className="map"
        role="application"
        aria-label="THU night map preview"
        data-minute={minute}
        data-intensity={intensity}
      >
        <Stage
          width={size.width}
          height={size.height}
          options={{ backgroundColor: 0x102821, antialias: false }}
        >
          <ConvexProvider client={convex}>
            <PixiGame
              game={game}
              worldId={'night-preview' as Id<'worlds'>}
              engineId={'night-preview' as Id<'engines'>}
              historicalTime={undefined}
              width={size.width}
              height={size.height}
              setSelectedElement={() => undefined}
              currentPlayerId={follow ? model.local.player.id : undefined}
              followPlayerId={follow ? model.local.player.id : undefined}
              universityId="thu_town"
              nightArtworkUrl={getCampusNightArtwork('thu_town', worldMap)}
              streetlightIntensity={intensity}
              viewMode={follow ? 'player' : 'visitor-overview'}
            />
            <Inspector game={game} collisions={collisions} />
          </ConvexProvider>
        </Stage>
      </div>
      <footer>
        <div className="walk-buttons">
          <span>Walk to</span>
          <button onClick={() => move(21, 11)}>Auditorium</button>
          <button onClick={() => move(32, 29)}>Library</button>
          <button onClick={() => move(20, 38)}>South gate</button>
          <button onClick={() => move(10, 11)}>Bridge</button>
        </div>
        <label>
          <input
            type="checkbox"
            checked={collisions}
            onChange={(event) => setCollisions(event.target.checked)}
          />{' '}
          Show blocked tiles
        </label>
        <p role="status" data-frame={frame}>
          Student: {position.x.toFixed(1)}, {position.y.toFixed(1)} ·{' '}
          {model.local.player.pathfinding ? 'Walking' : 'Standing'}
        </p>
        <p className="hint">
          Use the walk buttons or arrow keys. Choose “Follow student” to click paths and zoom. Local
          simulation using the game’s renderer and movement rules.
        </p>
      </footer>
    </main>
  );
}
createRoot(document.getElementById('root')!).render(<Preview />);
