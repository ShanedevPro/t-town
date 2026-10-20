import { useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Stage, useApp, useTick } from '@pixi/react';
import { ConvexProvider, ConvexReactClient } from 'convex/react';
import type { Id } from '../convex/_generated/dataModel';
import { World } from '../convex/aiTown/world';
import { WorldMap } from '../convex/aiTown/worldMap';
import { Agent } from '../convex/aiTown/agent';
import { PlayerDescription } from '../convex/aiTown/playerDescription';
import { allocGameId } from '../convex/aiTown/ids';
import { toSerializedCampusWorldMap } from '../convex/campus/worldMaps';
import { getGovernanceNpcDescriptionsForUniversity } from '../convex/campus/npcs';
import { jiahaoCharacter } from '../data/residentCharacters';
import { LocalCampusPlayer } from './localCampusPlayer';
import type { ServerGame } from './hooks/serverGame';
import PixiGame from './components/PixiGame';
import { getCampusNightArtwork } from './components/game-shell/campusNightArtwork';
import './i18n';
import './resident-preview.css';

// Frontend-only art review. Uses the real THU map, collision rules and renderer.
// Never connects to a production backend, creates accounts or edits world data.
const client = new ConvexReactClient(window.location.origin);
const worldMap = new WorldMap(toSerializedCampusWorldMap('thu_town'));
const roster = getGovernanceNpcDescriptionsForUniversity('thu_town').slice(0, 5);
function nearest(x: number, y: number) {
  let best = { x: 0, y: 0 },
    distance = Infinity;
  for (let tx = 0; tx < worldMap.width; tx++)
    for (let ty = 0; ty < worldMap.height; ty++) {
      if (!worldMap.objectTiles.every((layer) => layer[tx]?.[ty] === -1)) continue;
      const d = (tx - x) ** 2 + (ty - y) ** 2;
      if (d < distance) {
        best = { x: tx, y: ty };
        distance = d;
      }
    }
  return best;
}
function makeModel() {
  const positions = [
    [18, 30],
    [22, 30],
    [18, 33],
    [22, 33],
  ];
  const base = new World({
    nextId: 30,
    conversations: [],
    players: positions.map(([x, y], i) => ({
      id: allocGameId('players', i + 1),
      position: nearest(x, y),
      facing: { dx: 0, dy: 1 },
      speed: 0,
      lastInput: 0,
    })),
    agents: positions.map((_, i) => ({
      id: allocGameId('agents', i + 1),
      playerId: allocGameId('players', i + 1),
    })),
  });
  const local = new LocalCampusPlayer(worldMap);
  const world = local.attachWorld(base);
  local.player.position = nearest(20, 31);
  // The first resident is steerable for art inspection; no extra sixth student.
  const first = new Agent({ id: allocGameId('agents', 0), playerId: local.player.id });
  world.agents.set(first.id, first);
  const descriptions = new Map(
    [...base.players.values()].map((p, i) => [
      p.id,
      new PlayerDescription({
        playerId: p.id,
        name: roster[i + 1].name,
        description: roster[i + 1].description,
        character: roster[i + 1].character,
        governanceRole: roster[i + 1].role,
        universityId: 'thu_town',
      }),
    ]),
  );
  return { local, world, descriptions };
}

function Inspector({ game }: { game: ServerGame }) {
  const app = useApp();
  useTick(() => {
    const viewport = app.stage.children.find((c) => c.name === 'viewport') ?? app.stage.children[0];
    const sprites: any[] = [];
    const visit = (node: any) => {
      if (node.name === 'character' && node.children?.[1]) {
        const sprite = node.children.find((c: any) => Array.isArray(c.textures));
        if (sprite?.texture?.baseTexture?.resource?.url?.includes('/assets/characters/'))
          sprites.push({
            x: node.x,
            y: node.y,
            frame: sprite.currentFrame,
            playing: sprite.playing,
            texture: sprite.texture?.baseTexture?.resource?.url,
            frames: sprite.totalFrames,
            textureFrame: { x: sprite.texture.frame.x, y: sprite.texture.frame.y },
            animationSpeed: sprite.animationSpeed,
            scaleX: sprite.scale.x,
          });
      }
      for (const child of node.children ?? []) visit(child);
    };
    visit(viewport);
    (window as any).__residentPreview = {
      count: game.world.agents.size,
      players: game.world.players.size,
      position: { ...game.world.players.get(game.currentPlayerId!)!.position },
      facing: { ...game.world.players.get(game.currentPlayerId!)!.facing },
      moving: !!game.world.players.get(game.currentPlayerId!)!.pathfinding,
      sprites,
    };
  });
  return null;
}

function Preview() {
  const model = useMemo(makeModel, []);
  const [, render] = useState(0);
  const [night, setNight] = useState(false);
  const [overview, setOverview] = useState(false);
  const [oldSkin, setOldSkin] = useState(false);
  const [auto, setAuto] = useState(false);
  const [size, setSize] = useState({ width: 1100, height: 700 });
  const host = useRef<HTMLDivElement>(null);
  const move = (dx: number, dy: number) => {
    setAuto(false);
    const p = model.local.player.position;
    model.local.moveTo(model.world, nearest(Math.round(p.x) + dx, Math.round(p.y) + dy));
    render((n) => n + 1);
  };
  useEffect(() => {
    const observer = new ResizeObserver(([e]) =>
      setSize({ width: Math.floor(e.contentRect.width), height: Math.floor(e.contentRect.height) }),
    );
    observer.observe(host.current!);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    let raf = 0,
      previous = performance.now(),
      waypoint = 0;
    const points = [
      [20, 31],
      [24, 31],
      [24, 34],
      [20, 34],
    ];
    const tick = (now: number) => {
      if (!document.hidden) {
        if (auto && !model.local.player.pathfinding) {
          const [x, y] = points[waypoint++ % points.length];
          model.local.moveTo(model.world, nearest(x, y));
        }
        if (model.local.advance(model.world, now - previous)) render((n) => n + 1);
      }
      previous = now;
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [model, auto]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).matches('input,select,textarea')) return;
      const dirs: Record<string, [number, number]> = {
        ArrowUp: [0, -3],
        ArrowDown: [0, 3],
        ArrowLeft: [-3, 0],
        ArrowRight: [3, 0],
      };
      if (!dirs[e.key]) return;
      e.preventDefault();
      move(...dirs[e.key]);
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  });
  const descriptions = new Map(model.descriptions);
  descriptions.set(
    model.local.player.id,
    new PlayerDescription({
      playerId: model.local.player.id,
      name: roster[0].name,
      description: roster[0].description,
      character: oldSkin ? roster[0].character : jiahaoCharacter.name,
    }),
  );
  const game: ServerGame = {
    world: model.world,
    worldMap,
    playerDescriptions: descriptions,
    agentDescriptions: new Map(),
    currentPlayerId: model.local.player.id,
    localMovement: {
      react: () => undefined,
      moveTo: (point) => {
        setAuto(false);
        return model.local.moveTo(model.world, point);
      },
    },
  };
  return (
    <main className="resident-preview">
      <header>
        <div>
          <small>T-TOWN · LOCAL ART REVIEW</small>
          <h1>嘉豪 · Walking preview</h1>
        </div>
        <span>All four walks updated · 5 residents</span>
      </header>
      <section className="toolbar" aria-label="Preview controls">
        <button onClick={() => setOldSkin(!oldSkin)} aria-pressed={oldSkin}>
          {oldSkin ? 'Show 嘉豪 skin' : 'Compare old skin'}
        </button>
        <button onClick={() => setNight(!night)} aria-pressed={night}>
          {night ? 'Day' : 'Night'}
        </button>
        <button onClick={() => setOverview(!overview)} aria-pressed={overview}>
          {overview ? 'Follow character' : 'Town overview'}
        </button>
        <button
          onClick={() => {
            if (auto) model.local.moveTo(model.world, null);
            setAuto(!auto);
          }}
          aria-pressed={auto}
        >
          {auto ? 'Stop walking' : 'Auto walk'}
        </button>
        <button
          onClick={() => {
            setAuto(false);
            model.local.moveTo(model.world, null);
            render((n) => n + 1);
          }}
        >
          Stand still
        </button>
      </section>
      <div className="resident-map" ref={host} role="application" aria-label="THU resident preview">
        <Stage
          width={size.width}
          height={size.height}
          options={{ backgroundColor: 0x18351e, antialias: false }}
        >
          <ConvexProvider client={client}>
            <PixiGame
              key={`${size.width}:${size.height}:${overview}`}
              game={game}
              worldId={'resident-preview' as Id<'worlds'>}
              engineId={'resident-preview' as Id<'engines'>}
              historicalTime={undefined}
              width={size.width}
              height={size.height}
              currentPlayerId={overview ? undefined : model.local.player.id}
              followPlayerId={overview ? undefined : model.local.player.id}
              universityId="thu_town"
              nightArtworkUrl={getCampusNightArtwork('thu_town', worldMap)}
              streetlightIntensity={night ? 1 : 0}
              setSelectedElement={() => undefined}
              viewMode={overview ? 'visitor-overview' : 'player'}
            />
            <Inspector game={game} />
          </ConvexProvider>
        </Stage>
      </div>
      <footer>
        <nav aria-label="Walk direction">
          <button onClick={() => move(-3, 0)} aria-label="Walk left">
            ←
          </button>
          <button onClick={() => move(0, -3)} aria-label="Walk up">
            ↑
          </button>
          <button onClick={() => move(0, 3)} aria-label="Walk down">
            ↓
          </button>
          <button onClick={() => move(3, 0)} aria-label="Walk right">
            →
          </button>
        </nav>
        <p>
          Click a path or use arrow keys. Scroll to zoom. Names and personalities remain unchanged.
        </p>
      </footer>
    </main>
  );
}
createRoot(document.getElementById('root')!).render(<Preview />);
