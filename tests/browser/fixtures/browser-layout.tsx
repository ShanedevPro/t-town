// Backend-free layout fixture: real THU renderer and player dock, no identities or queries.
import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Stage, useApp } from '@pixi/react';
import { ConvexProvider, ConvexReactClient } from 'convex/react';
import { Viewport } from 'pixi-viewport';
import { useElementSize } from 'usehooks-ts';
import { useTranslation } from 'react-i18next';
import { PixiGame } from '../../../src/components/PixiGame';
import { BetaApplicationGroupCard } from '../../../src/components/entry/BetaApplicationGroup';
import { BottomDock, GameMenuModal } from '../../../src/components/GameShell';
import type { ModalName } from '../../../src/components/game-shell/shared';
import { WorldMap } from '../../../convex/aiTown/worldMap';
import { World } from '../../../convex/aiTown/world';
import { parseGameId } from '../../../convex/aiTown/ids';
import { PlayerDescription } from '../../../convex/aiTown/playerDescription';
import { characters } from '../../../data/characters';
import { BetaApplicationScreen } from '../../../src/components/entry/EntryFlow';
import type { BetaApplicationSubmission } from '../../../src/components/entry/betaApplication';
import type { Id } from '../../../convex/_generated/dataModel';
import type { ServerGame } from '../../../src/hooks/serverGame';
import { toSerializedCampusWorldMap } from '../../../convex/campus/worldMaps';
import '../../../src/index.css';
import i18n from '../../../src/i18n';

const params = new URLSearchParams(location.search);
void i18n.changeLanguage(params.get('lang') ?? 'en');
document.documentElement.dataset.ttownUiV2 = params.get('ui') ?? 'false';
const convex = new ConvexReactClient('http://127.0.0.1:9');
const player = params.has('player')
  ? {
      id: parseGameId('players', 'p:0'),
      position: { x: 20, y: 20 },
      facing: { dx: 1, dy: 0 },
      speed: 0,
      lastInput: 0,
    }
  : undefined;
const game: ServerGame = {
  worldMap: new WorldMap(toSerializedCampusWorldMap('thu_town')),
  world: new World({ nextId: 0, players: player ? [player] : [], conversations: [], agents: [] }),
  playerDescriptions: new Map(
    player
      ? [
          [
            player.id,
            new PlayerDescription({
              playerId: player.id,
              name: 'Layout Student',
              description: 'Synthetic layout fixture',
              character: characters[0].name,
            }),
          ],
        ]
      : [],
  ),
  agentDescriptions: new Map(),
};

function CameraBounds() {
  const app = useApp();
  useEffect(() => {
    const report = () => {
      const viewport = app.stage.children.find((child) => child instanceof Viewport) as
        | Viewport
        | undefined;
      const output = document.querySelector('[data-testid="camera-bounds"]');
      if (!viewport || !output) return;
      output.textContent = JSON.stringify({
        left: viewport.left,
        right: viewport.right,
        top: viewport.top,
        bottom: viewport.bottom,
        worldWidth: viewport.worldWidth,
        worldHeight: viewport.worldHeight,
        scale: viewport.scale.x,
      });
    };
    const interval = window.setInterval(report, 100);
    return () => window.clearInterval(interval);
  }, [app]);
  return null;
}

function Fixture() {
  const { t } = useTranslation();
  const [ref, { width, height }] = useElementSize();
  const [action, setAction] = useState<ModalName>(null);
  const [locateGoldieRequest, setLocateGoldieRequest] = useState(0);
  return (
    <section
      className="webgame-shell webgame-viewport overflow-hidden"
      style={{ fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace' }}
    >
      {params.has('largeText') && (
        <style>{'.webgame-dock-label { font-size: 20px; line-height: 1.4; }'}</style>
      )}
      <div className="webgame-viewport-frame relative h-full overflow-hidden border-[6px] border-[#24140d]">
        <header className="webgame-hud absolute z-30 top-0 left-0 right-0 bg-[#7c4728] text-white">
          <button onClick={() => setLocateGoldieRequest((value) => value + 1)}>
            Locate Goldie
          </button>
          <output data-testid="dock-action">{action}</output>
          <output hidden data-testid="camera-bounds" />
        </header>
        <div
          ref={ref}
          className="absolute left-0 right-0 top-[var(--ttown-hud-height)] bottom-[var(--ttown-dock-height)]"
          data-testid="fixture-map"
        >
          {width > 0 && height > 0 && (
            <Stage width={width} height={height} options={{ backgroundColor: 0x7ab5ff }}>
              <ConvexProvider client={convex}>
                <PixiGame
                  worldId={'fixture' as Id<'worlds'>}
                  engineId={'fixture' as Id<'engines'>}
                  game={game}
                  historicalTime={undefined}
                  width={width}
                  height={height}
                  setSelectedElement={() => undefined}
                  viewMode={player ? 'player' : 'visitor-overview'}
                  currentPlayerId={player?.id}
                  locateRequest={locateGoldieRequest}
                  universityId="thu_town"
                  locateGoldieRequest={locateGoldieRequest}
                />
                <CameraBounds />
              </ConvexProvider>
            </Stage>
          )}
        </div>
        <BottomDock t={t} setModal={setAction} activeModal={action} hasNew={false} />
      </div>
    </section>
  );
}
const root = createRoot(document.getElementById('root')!);
function ApplicationFixture() {
  const [submission, setSubmission] = useState<BetaApplicationSubmission>();
  return (
    <main className="p-3">
      <BetaApplicationScreen
        initialEmail="qa-fixture@mails.tsinghua.edu.cn"
        afterSubmit={
          <BetaApplicationGroupCard
            contact={
              params.has('noQr')
                ? null
                : {
                    email: undefined,
                    wechat: {
                      title: 'T-Town',
                      qrUrl: params.get('qrUrl') ?? '/ai-town/qa-group-qr.png',
                      ...(params.has('expiredQr') ? { expiresAt: 1 } : {}),
                    },
                  }
            }
          />
        }
        onBack={() => undefined}
        onSubmit={(input) => {
          setSubmission(input);
          return Promise.resolve({ accepted: true, receiptId: 'fixture-receipt' });
        }}
      />
      <output hidden data-testid="application-payload">
        {submission ? JSON.stringify(submission) : ''}
      </output>
    </main>
  );
}
function MenuFixture() {
  const { t } = useTranslation();
  return (
    <GameMenuModal
      t={t}
      setModal={() => undefined}
      onEditProfile={() => undefined}
      onSignOut={() => undefined}
      onDeleteAccount={() => undefined}
      signingOut={false}
      deletingAccount={false}
    />
  );
}
root.render(
  params.get('screen') === 'application' ? (
    <ApplicationFixture />
  ) : params.get('screen') === 'menu' ? (
    <MenuFixture />
  ) : (
    <Fixture />
  ),
);
if (import.meta.hot) import.meta.hot.dispose(() => root.unmount());
