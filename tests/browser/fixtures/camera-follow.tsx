import React, { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Stage, useApp } from '@pixi/react';
import { Container, UPDATE_PRIORITY } from 'pixi.js';
import { Viewport } from 'pixi-viewport';
import { ConvexProvider, type ConvexReactClient } from 'convex/react';
import { World } from '../../../convex/aiTown/world';
import { WorldMap } from '../../../convex/aiTown/worldMap';
import { PlayerDescription } from '../../../convex/aiTown/playerDescription';
import { toSerializedCampusWorldMap } from '../../../convex/campus/worldMaps';
import { packSampleRecord, type History } from '../../../convex/engine/historicalObject';
import { locationFields, playerLocation } from '../../../convex/aiTown/location';
import type { Id } from '../../../convex/_generated/dataModel';
import { LocalCampusPlayer } from '../../../src/localCampusPlayer';
import { useLocalCampusGame } from '../../../src/hooks/useLocalCampusGame';
import { PixiGame } from '../../../src/components/PixiGame';
import type { ServerGame } from '../../../src/hooks/serverGame';
import '../../../src/index.css';
import '../../../src/i18n';
const shared = new URLSearchParams(location.search).has('shared');
const map = new WorldMap(toSerializedCampusWorldMap('thu_town'));
const controller = new LocalCampusPlayer(map);
const world = controller.attachWorld(
  new World({ nextId: 0, players: [], agents: [], conversations: [] }),
);
controller.player.position = { x: 18, y: 26 };
const base: ServerGame = {
  world: shared ? world : new World({ nextId: 0, players: [], agents: [], conversations: [] }),
  worldMap: map,
  agentDescriptions: new Map(),
  playerDescriptions: new Map([
    [
      controller.player.id,
      new PlayerDescription({
        playerId: controller.player.id,
        name: 'Camera tester',
        description: '',
        character: 'f1',
      }),
    ],
  ]),
};
const client = {
  mutation: (_fn: unknown, input: { args: { destination: { x: number; y: number } } }) => {
    controller.moveTo(world, input.args.destination);
    return Promise.resolve('fixture-input');
  },
  watchQuery: () => ({
    localQueryResult: () => ({ kind: 'ok', value: {} }),
    onUpdate: () => () => undefined,
  }),
} as unknown as ConvexReactClient;
let game: ServerGame;
let publishedWorld = new World(world.serialize());
const samples: Record<string, unknown>[] = [];
let command: (x: number, y: number, guided?: boolean) => void;
let stop: () => void;
let locate: () => void;
let locateGoldie: () => void;
let toggleMounted: () => void;
let toggleVisitor: () => void;
let toggleBlocked: () => void;
let probeApp: ReturnType<typeof useApp>;
let initialized = false;
function Probe() {
  const app = useApp();
  useEffect(() => {
    probeApp = app;
    const tick = () => {
      const viewport = app.stage.children.find((c) => c instanceof Viewport) as
        | Viewport
        | undefined;
      const character = (
        viewport?.getChildByName('campus-entities') as Container | undefined
      )?.children.find((c) => c.name === 'character');
      if (!viewport || !character) return;
      const currentPlayer = game.currentPlayerId && game.world.players.get(game.currentPlayerId);
      samples.push({
        time: performance.now(),
        centerX: viewport.center.x,
        centerY: viewport.center.y,
        scale: viewport.scale.x,
        displayX: character.x,
        displayY: character.y,
        rawX: currentPlayer?.position.x,
        rawY: currentPlayer?.position.y,
      });
    };
    app.ticker.add(tick, undefined, UPDATE_PRIORITY.LOW + 0.5);
    return () => {
      app.ticker.remove(tick);
    };
  }, [app]);
  return null;
}
function Review() {
  const [size, resize] = useState({ width: innerWidth, height: innerHeight - 50 });
  const [revision, render] = useState(0);
  const [historicalTime, time] = useState<number>();
  const [guided, guide] = useState(false);
  const [locateRequest, requestLocate] = useState(0);
  const [goldieRequest, requestGoldie] = useState(0);
  const [followRequest, requestFollow] = useState(0);
  const [mounted, mount] = useState(true);
  const [visitor, visit] = useState(false);
  const [blocked, block] = useState(false);
  const personal = useLocalCampusGame(
    base,
    { _id: 'fixture-profile' as Id<'studentProfiles'>, nickname: 'Camera tester', avatar: 'f1' },
    !shared,
    'fixture-world' as Id<'worlds'>,
  )!;
  game = shared
    ? { ...base, world: publishedWorld, currentPlayerId: controller.player.id }
    : personal;
  if (!initialized && game.currentPlayerId) {
    game.world.players.get(game.currentPlayerId)!.position = { x: 18, y: 26 };
    initialized = true;
  }
  command = (x, y, isGuided = false) => {
    guide(isGuided);
    requestFollow((v) => v + 1);
    if (shared) controller.moveTo(world, { x, y });
    else game.localMovement!.moveTo({ x, y });
    render((v) => v + 1);
  };
  stop = () => {
    if (shared) controller.moveTo(world, null);
    else game.localMovement!.moveTo(null);
  };
  locate = () => requestLocate((v) => v + 1);
  locateGoldie = () => requestGoldie((v) => v + 1);
  toggleMounted = () => mount((v) => !v);
  toggleVisitor = () => visit((v) => !v);
  toggleBlocked = () => block((v) => !v);
  const history = useRef<Record<string, History>>({});
  useEffect(() => {
    const onResize = () => resize({ width: innerWidth, height: innerHeight - 50 });
    addEventListener('resize', onResize);
    let raf = 0,
      previous = performance.now(),
      published = 0,
      snapshotTime = 0;
    const step = (now: number) => {
      if (shared && document.visibilityState !== 'hidden') {
        controller.advance(world, now - previous);
        const pose = playerLocation(controller.player);
        for (const [key, value] of Object.entries(pose)) {
          history.current[key] ??= { initialValue: value, samples: [] };
          history.current[key].samples.push({ time: now, value });
        }
        if (now - snapshotTime > 2000) {
          const nextWorld = new World(world.serialize());
          nextWorld.historicalLocations = publishedWorld.historicalLocations;
          publishedWorld = nextWorld;
          snapshotTime = now;
        }
        if (now - published > 200) {
          publishedWorld.historicalLocations ??= new Map();
          publishedWorld.historicalLocations.set(
            controller.player.id,
            packSampleRecord(
              locationFields as { name: string; precision: number }[],
              history.current,
            ),
          );
          published = now;
        }
        time(now - 220);
        render((v) => v + 1);
      }
      previous = now;
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(raf);
      removeEventListener('resize', onResize);
    };
  }, []);
  return (
    <>
      <div style={{ height: 50, color: '#fff', background: '#402b1c' }}>
        Deterministic camera fixture · {shared ? 'shared historical' : 'personal RAF'} · {revision}
        <button onClick={() => command(31, 26, true)}>Guided route</button>
        <button onClick={locate}>Locate me</button>
      </div>
      <Stage
        width={size.width}
        height={size.height}
        options={{ backgroundColor: 0x263e30, antialias: false }}
      >
        <ConvexProvider client={client}>
          {mounted && (
            <PixiGame
              game={{ ...game }}
              worldId={'fixture-world' as Id<'worlds'>}
              engineId={'fixture-engine' as Id<'engines'>}
              universityId="thu_town"
              width={size.width}
              height={size.height}
              historicalTime={shared ? historicalTime : undefined}
              currentPlayerId={visitor ? undefined : game.currentPlayerId}
              followPlayerId={guided ? game.currentPlayerId : undefined}
              cameraFollowRequest={followRequest}
              locateRequest={locateRequest}
              locateGoldieRequest={goldieRequest}
              inputBlocked={blocked}
              viewMode={visitor ? 'visitor-overview' : 'player'}
              setSelectedElement={() => undefined}
              onManualMove={() => guide(false)}
            />
          )}
          <Probe />
        </ConvexProvider>
      </Stage>
    </>
  );
}
Object.assign(window, {
  cameraFixture: {
    command: (x: number, y: number, guided = false) => command(x, y, guided),
    locate: () => locate(),
    locateGoldie: () => locateGoldie(),
    toggleMounted: () => toggleMounted(),
    toggleVisitor: () => toggleVisitor(),
    toggleBlocked: () => toggleBlocked(),
    stop: () => stop(),
    snapshot: () => samples.at(-1),
    tickerCount: () => probeApp.ticker.count,
    samples: () => samples,
    clear: () => {
      samples.length = 0;
    },
    camera: () => probeApp.stage.children.find((c) => c instanceof Viewport),
  },
});
const root = createRoot(document.getElementById('root')!);
root.render(<Review />);
if (import.meta.hot) import.meta.hot.dispose(() => root.unmount());
