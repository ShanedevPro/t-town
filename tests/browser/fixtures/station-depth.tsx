import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Stage, useApp, useTick } from '@pixi/react';
import { Container } from 'pixi.js';
import { Viewport } from 'pixi-viewport';
import { ConvexProvider, type ConvexReactClient } from 'convex/react';
import { World } from '../../../convex/aiTown/world';
import { WorldMap } from '../../../convex/aiTown/worldMap';
import { PlayerDescription } from '../../../convex/aiTown/playerDescription';
import { blockedWithPositions } from '../../../convex/aiTown/movement';
import { toSerializedCampusWorldMap } from '../../../convex/campus/worldMaps';
import type { Id } from '../../../convex/_generated/dataModel';
import { LocalCampusPlayer } from '../../../src/localCampusPlayer';
import { PixiGame } from '../../../src/components/PixiGame';
import type { ServerGame } from '../../../src/hooks/serverGame';
import '../../../src/index.css';
import '../../../src/i18n';

// Actual PixiGame, Player, Character and pathfinding; all state stays in this fixture.
const map = new WorldMap(toSerializedCampusWorldMap('thu_town'));
const controller = new LocalCampusPlayer(map);
const world = controller.attachWorld(
  new World({ nextId: 0, players: [], agents: [], conversations: [] }),
);
controller.player.human = undefined;
controller.player.position = { x: 20, y: 20.1 };
const game: ServerGame = {
  world,
  worldMap: map,
  agentDescriptions: new Map(),
  playerDescriptions: new Map([
    [
      controller.player.id,
      new PlayerDescription({
        playerId: controller.player.id,
        name: 'Preview NPC',
        description: '',
        character: 'npc-president',
      }),
    ],
  ]),
};
// PixiGame needs the context to construct a send callback. Network input is never allowed here.
const client = {
  mutation: () => {
    throw new Error('Network writes are disabled in this fixture');
  },
} as unknown as ConvexReactClient;

function Probe({ onInspect }: { onInspect: (text: string) => void }) {
  const app = useApp();
  const focused = useRef(false);
  const lastReport = useRef('');
  const lastTime = useRef(0);
  useTick(() => {
    const viewport = app.stage.children.find((child) => child instanceof Viewport) as
      | Viewport
      | undefined;
    if (!viewport) return;
    if (!focused.current) {
      viewport.setZoom(3);
      viewport.moveCenter(656, 670);
      focused.current = true;
    }
    if (performance.now() - lastTime.current < 100) return;
    lastTime.current = performance.now();
    const entities = viewport.getChildByName('campus-entities') as Container | undefined;
    const ordered = entities?.children.filter(
      (child) => child.name === 'character' || child.name === 'signal-station',
    );
    const text =
      ordered?.map((child) => `${child.name} (${child.zIndex.toFixed(1)})`).join(' -> ') ||
      'Loading sprites';
    if (text !== lastReport.current) {
      lastReport.current = text;
      onInspect(text);
    }
  });
  return null;
}

function Review() {
  const [, render] = useState(0);
  const [order, setOrder] = useState('Loading sprites');
  const [opens, setOpens] = useState(0);
  const [selected, setSelected] = useState(0);
  const [blocked, setBlocked] = useState(false);
  const [notifications, setNotifications] = useState(false);
  const [width, setWidth] = useState(Math.min(1000, window.innerWidth - 32));
  const onInspect = useCallback((text: string) => setOrder(text), []);
  useEffect(() => {
    const resize = () => setWidth(Math.min(1000, window.innerWidth - 32));
    window.addEventListener('resize', resize);
    let frame = 0;
    let last = performance.now();
    const step = (now: number) => {
      if (controller.advance(world, now - last)) {
        if (blockedWithPositions(controller.player.position, [], map)) setBlocked(true);
        render((value) => value + 1);
      }
      last = now;
      frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('resize', resize);
    };
  }, []);
  const place = (x: number, y: number) => {
    controller.moveTo(world, null);
    controller.player.position = { x, y };
    setBlocked(false);
    render((value) => value + 1);
  };
  const height = Math.min(620, Math.max(360, window.innerHeight - 190));
  return (
    <main
      style={{
        maxWidth: 1032,
        margin: 'auto',
        padding: 16,
        color: '#fff0bd',
        fontFamily: 'monospace',
      }}
    >
      <h1 style={{ fontSize: 20 }}>Signal station depth review</h1>
      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', margin: '12px 0' }}>
        <button onClick={() => place(20, 20.1)}>Behind</button>
        <button onClick={() => place(20, 20.8)}>Front</button>
        <button
          onClick={() => {
            place(19, 21);
            controller.moveTo(world, { x: 21, y: 21 });
          }}
        >
          Walk around
        </button>
        <button
          onClick={() => {
            place(19, 21);
            controller.moveTo(world, { x: 20, y: 22 });
          }}
        >
          Approach
        </button>
        <button onClick={() => setNotifications((value) => !value)}>Notifications</button>
      </div>
      <output data-testid="depth-state" style={{ display: 'block', marginBottom: 8 }}>
        {order} | blocked visited: {String(blocked)} | station opens: {opens} | character clicks:{' '}
        {selected}
      </output>
      <output data-testid="position" style={{ display: 'block', marginBottom: 8 }}>
        Position {controller.player.position.x.toFixed(2)},{' '}
        {controller.player.position.y.toFixed(2)}
      </output>
      <Stage
        width={width}
        height={height}
        options={{ backgroundColor: 0x263e30, antialias: false }}
      >
        <ConvexProvider client={client}>
          <PixiGame
            game={{ ...game }}
            worldId={'fixture-world' as Id<'worlds'>}
            engineId={'fixture-engine' as Id<'engines'>}
            universityId="thu_town"
            width={width}
            height={height}
            historicalTime={undefined}
            setSelectedElement={() => setSelected((value) => value + 1)}
            onSocialStationClick={() => setOpens((value) => value + 1)}
            socialStationState={{
              eligible: true,
              activePostCategory: null,
              pendingThreadCount: 0,
              unreadMessageCount: notifications ? 1 : 0,
            }}
          />
          <Probe onInspect={onInspect} />
        </ConvexProvider>
      </Stage>
    </main>
  );
}
document.body.style.background = '#263e30';
const root = createRoot(document.getElementById('root')!);
root.render(<Review />);
if (import.meta.hot) import.meta.hot.dispose(() => root.unmount());
