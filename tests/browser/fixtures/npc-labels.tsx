import { getCampusNightArtwork } from '../../../src/components/game-shell/campusNightArtwork';
import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Stage, useApp, useTick } from '@pixi/react';
import { AnimatedSprite, Container, Text } from 'pixi.js';
import { Viewport } from 'pixi-viewport';
import { ConvexProvider, type ConvexReactClient } from 'convex/react';
import { World } from '../../../convex/aiTown/world';
import { parseGameId } from '../../../convex/aiTown/ids';
import { Agent } from '../../../convex/aiTown/agent';
import { WorldMap } from '../../../convex/aiTown/worldMap';
import { PlayerDescription } from '../../../convex/aiTown/playerDescription';
import { toSerializedCampusWorldMap } from '../../../convex/campus/worldMaps';
import type { Id } from '../../../convex/_generated/dataModel';
import { LocalCampusPlayer } from '../../../src/localCampusPlayer';
import { PixiGame } from '../../../src/components/PixiGame';
import { getGoldiePosition } from '../../../src/components/goldie/position';
import type { ServerGame } from '../../../src/hooks/serverGame';
import '../../../src/index.css';
import '../../../src/i18n';

const map = new WorldMap(toSerializedCampusWorldMap('thu_town'));
const controller = new LocalCampusPlayer(map);
const world = controller.attachWorld(
  new World({
    nextId: 3,
    agents: [],
    conversations: [],
    players: [
      {
        id: 'p:1',
        human: 'fixture-student',
        position: { x: 36, y: 11 },
        facing: { dx: 0, dy: 1 },
        speed: 0,
        lastInput: 0,
      },
      { id: 'p:2', position: { x: 38, y: 11 }, facing: { dx: 0, dy: 1 }, speed: 0, lastInput: 0 },
    ],
  }),
);
controller.player.human = undefined;
controller.player.position = { x: 33, y: 11 };
const agent = new Agent({ id: 'a:1', playerId: controller.player.id });
world.agents.set(agent.id, agent);
const game: ServerGame = {
  world,
  worldMap: map,
  agentDescriptions: new Map(),
  playerDescriptions: new Map([
    [
      controller.player.id,
      new PlayerDescription({
        playerId: controller.player.id,
        name: '林校长',
        description: '',
        character: 'npc-president',
      }),
    ],
    [
      parseGameId('players', 'p:1'),
      new PlayerDescription({
        playerId: 'p:1',
        name: 'Human Student',
        description: '',
        character: 'f1',
      }),
    ],
    [
      parseGameId('players', 'p:2'),
      new PlayerDescription({
        playerId: 'p:2',
        name: 'No Agent',
        description: '',
        character: 'f2',
      }),
    ],
  ]),
};
const client = {
  mutation: () => {
    throw new Error('Network writes forbidden in local render fixture');
  },
} as unknown as ConvexReactClient;
let viewport: Viewport | undefined;
let appStage: Container;
const walkTree = (node: Container): Container[] => [
  node,
  ...(node.children ?? []).flatMap((child) => walkTree(child as Container)),
];
const inspect = () =>
  walkTree(appStage)
    .filter((n) => n instanceof Text)
    .map((n) => {
      const text = n as Text;
      const bounds = text.getBounds();
      return {
        text: text.text,
        y: text.y,
        eventMode: text.eventMode,
        parentName: text.parent?.name,
        parentZ: text.parent?.zIndex,
        bounds: { x: bounds.x, y: bounds.y, width: bounds.width, height: bounds.height },
      };
    });
function Probe() {
  const app = useApp();
  useTick(() => {
    appStage = app.stage;
    const next = app.stage.children.find((c) => c instanceof Viewport) as Viewport | undefined;
    if (next && next !== viewport) {
      viewport = next;
      viewport.setZoom(2.5);
      viewport.moveCenter(1120, 336);
    }
  });
  return null;
}
function Review() {
  const [mode, setMode] = useState<'player' | 'visitor-overview'>('player');
  const [, render] = useState(0);
  const [selected, setSelected] = useState('');
  const [goldieOpens, setGoldieOpens] = useState(0);
  const [boardOpens, setBoardOpens] = useState(0);
  const [worldRunning, setWorldRunning] = useState(false);
  const [goldieBusy, setGoldieBusy] = useState(false);
  const [worldTime, setWorldTime] = useState<number>();
  useEffect(() => {
    if (!worldRunning) return;
    const timer = window.setInterval(() => setWorldTime((time) => (time ?? 1000) + 50), 50);
    return () => window.clearInterval(timer);
  }, [worldRunning]);
  const [size, setSize] = useState({
    width: Math.min(1100, innerWidth - 24),
    height: Math.min(640, innerHeight - 130),
  });
  useEffect(() => {
    const resize = () =>
      setSize({ width: Math.min(1100, innerWidth - 24), height: Math.min(640, innerHeight - 130) });
    window.addEventListener('resize', resize);
    let frame = 0;
    let last = performance.now();
    const tick = (now: number) => {
      if (controller.advance(world, now - last)) render((n) => n + 1);
      last = now;
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('resize', resize);
    };
  }, []);
  useEffect(() => {
    (window as any).npcFixture = {
      inspect,
      setWorldRunning,
      setGoldieBusy,
      setWorldTime,
      goldie: () => {
        const npc = walkTree(appStage).find((n) => n.name === 'goldie-npc')!;
        const sprite = walkTree(npc).find((n) => n instanceof AnimatedSprite) as AnimatedSprite;
        const label = walkTree(npc).find((n) => n instanceof Text) as Text;
        return (
          sprite && {
            frame: sprite.currentFrame,
            scaleY: sprite.scale.y,
            feet: sprite.y + (47 - 24) * sprite.scale.y,
            x: npc.x,
            y: npc.y,
            labelY: label.y,
            hitArea: npc.hitArea,
            point: npc.toGlobal({ x: 0, y: 0 }),
            textureWidth: sprite.texture.baseTexture.width,
          }
        );
      },
      setMode,
      focus: (target = 'board', zoom = 2.5) => {
        const p = target === 'goldie' ? getGoldiePosition(map, 'thu_town')! : { x: 35, y: 10.5 };
        viewport?.plugins.remove('animate');
        viewport?.setZoom(zoom);
        viewport?.moveCenter(p.x * 32, p.y * 32);
      },
      bubble: (kind: string) => {
        agent.inProgressOperation =
          kind === 'thinking'
            ? { name: 'fixture', operationId: 'fixture', started: Date.now() }
            : undefined;
        world.conversations.clear();
        if (kind === 'speaking')
          world.conversations.set(parseGameId('conversations', 'c:1'), {
            isTyping: { playerId: controller.player.id },
          } as any);
        controller.player.reaction =
          kind === 'reaction'
            ? { kind: 'happy', startedAt: Date.now(), expiresAt: Date.now() + 60000 }
            : undefined;
        render((n) => n + 1);
      },
      place: (x: number, y: number) => {
        controller.moveTo(world, null);
        controller.player.position = { x, y };
        render((n) => n + 1);
      },
      walk: () => {
        controller.player.position = { x: 32, y: 10 };
        controller.moveTo(world, { x: 36, y: 10 });
        render((n) => n + 1);
      },
      position: () => controller.player.position,
      entities: () => {
        const entities = viewport?.getChildByName('campus-entities') as Container;
        return entities?.children.map((c) => ({
          name: c.name,
          z: c.zIndex,
          x: c.x,
          y: c.y,
          bounds: c.getBounds(),
        }));
      },
    };
  }, []);
  return (
    <main style={{ margin: 12, color: '#fff0bd', fontFamily: 'monospace' }}>
      <h1>NPC labels — actual PixiGame / local agents</h1>
      <p data-testid="mode">{mode}</p>
      <output data-testid="clicks">
        selected:{selected} goldie:{goldieOpens} board:{boardOpens}
      </output>
      <Stage
        width={size.width}
        height={size.height}
        options={{ backgroundColor: 0x263e30, antialias: false }}
      >
        <ConvexProvider client={client}>
          <PixiGame
            nightArtworkUrl={getCampusNightArtwork('thu_town', map)}
            streetlightIntensity={1}
            game={{ ...game }}
            worldId={'fixture-world' as Id<'worlds'>}
            engineId={'fixture-engine' as Id<'engines'>}
            universityId="thu_town"
            width={size.width}
            height={size.height}
            historicalTime={worldTime}
            worldRunning={worldRunning}
            goldieBusy={goldieBusy}
            viewMode={mode}
            setSelectedElement={(e) => setSelected(e?.id ?? '')}
            sponsorBoardEnabled
            onOpenSponsorBoard={() => setBoardOpens((n) => n + 1)}
            onOpenGoldie={() => setGoldieOpens((n) => n + 1)}
          />
          <Probe />
        </ConvexProvider>
      </Stage>
    </main>
  );
}
document.body.style.background = '#263e30';
const root = createRoot(document.getElementById('root')!);
root.render(<Review />);
if (import.meta.hot) import.meta.hot.dispose(() => root.unmount());
