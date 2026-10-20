import clsx from 'clsx';
import { ReactNode, useRef, useState } from 'react';
import PixiGame from './PixiGame.tsx';

import { useElementSize } from 'usehooks-ts';
import { Stage } from '@pixi/react';
import { ConvexProvider, useConvex, useQuery } from 'convex/react';
import PlayerDetails from './PlayerDetails.tsx';
import { api } from '../../convex/_generated/api';
import { useWorldHeartbeat } from '../hooks/useWorldHeartbeat.ts';
import { useHistoricalTime } from '../hooks/useHistoricalTime.ts';
import { DebugTimeManager } from './DebugTimeManager.tsx';
import { GameId } from '../../convex/aiTown/ids.ts';
import { ServerGame, useServerGame } from '../hooks/serverGame.ts';
import { Id } from '../../convex/_generated/dataModel.ts';
import CampusIssuesPanel from './CampusIssuesPanel.tsx';
import CampusMetricsPanel from './CampusMetricsPanel.tsx';
import CampusCouncilPanel from './CampusCouncilPanel.tsx';
import CampusNewsPanel from './CampusNewsPanel.tsx';
import Button from './buttons/Button.tsx';
import MusicButton from './buttons/MusicButton.tsx';
import InteractButton from './buttons/InteractButton.tsx';
import helpIcon from '../../assets/help.svg';
import interactImg from '../../assets/interact.svg';
import { CampusIssueDraftInput } from '../campusIssueDraft.ts';
import {
  campusHudTabs,
  defaultCampusHudPanel,
  getCampusHudViewState,
  selectCampusHudPanel,
  type CampusHudPanel,
  type CampusHudTabId,
} from '../campusHud.ts';
import { getFirstQuestText } from '../newUserJourney.ts';
import { type GameEntryHandoff } from './entry/EntryFlow.tsx';

export const SHOW_DEBUG_UI = !!import.meta.env.VITE_SHOW_DEBUG_UI;

export default function Game({
  onOpenHelp,
  entryHandoff,
}: {
  onOpenHelp?: () => void;
  entryHandoff?: GameEntryHandoff;
}) {
  const convex = useConvex();
  const [selectedElement, setSelectedElement] = useState<{
    kind: 'player';
    id: GameId<'players'>;
  }>();
  const [activeHudPanel, setActiveHudPanel] =
    useState<CampusHudPanel>(defaultCampusHudPanel);
  const [issueDraft, setIssueDraft] = useState<CampusIssueDraftInput | null>(null);
  const [gameWrapperRef, { width, height }] = useElementSize();

  const worldStatus = useQuery(api.world.defaultWorldStatus, {});
  const worldId = worldStatus?.worldId;
  const engineId = worldStatus?.engineId;

  const game = useServerGame(worldId);
  const campusTown = useQuery(api.campus.getDefaultTown);
  const currentProfile = useQuery(api.campus.getCurrentStudentProfile, {});
  const userStatus = useQuery(api.world.userStatus, worldId ? { worldId } : 'skip');

  // Send a periodic heartbeat to our world to keep it alive.
  useWorldHeartbeat(
    worldId,
    (game?.currentPlayerId ?? userStatus?.currentPlayerId ?? undefined) as
      | GameId<'players'>
      | undefined,
  );

  const worldState = useQuery(api.world.worldState, worldId ? { worldId } : 'skip');
  const { historicalTime, timeManager } = useHistoricalTime(worldState?.engine);

  const panelScrollViewRef = useRef<HTMLDivElement>(null);

  if (!worldId || !engineId || !game) {
    return (
      <div className="mx-auto flex h-[min(74vh,880px)] min-h-[560px] w-full max-w-[1500px] items-center justify-center bg-brown-900 text-brown-100 game-frame">
        <div className="box max-w-md">
          <div className="bg-brown-700 p-4 text-center">
            <h2 className="font-display text-3xl tracking-wider text-white shadow-solid">
              Loading T-Town
            </h2>
            <p className="mt-2 text-sm leading-tight text-brown-200">
              Starting the campus town simulation...
            </p>
          </div>
        </div>
      </div>
    );
  }
  const humanPlayerId = game.currentPlayerId ?? userStatus?.currentPlayerId ?? undefined;
  const humanPlayer = humanPlayerId
    ? game.world.players.get(humanPlayerId as GameId<'players'>)
    : undefined;
  const humanConversation = humanPlayer ? game.world.playerConversation(humanPlayer) : undefined;
  const { visiblePanel, isJournalPanel, isTalkPanelOpen, isMenuPanelOpen } = getCampusHudViewState({
    activeHudPanel,
    hasSelectedElement: !!selectedElement,
    hasHumanConversation: !!humanConversation,
  });
  const townName =
    entryHandoff?.campusId === 'pku_town'
      ? 'PKU-Town'
      : entryHandoff?.campusId === 'thu_town'
        ? 'THU-Town'
        : campusTown?.town?.shortName ?? campusTown?.universityId ?? 'T-Town';
  const playerLabel = entryHandoff?.profile?.nickname ?? currentProfile?.nickname ?? (humanPlayer ? 'Student' : 'Visitor');
  const playerStatus = humanPlayer ? 'In town' : currentProfile ? 'Profile ready' : 'Create profile';

  const selectDockTab = (tabId: CampusHudTabId) => {
    if (tabId !== 'talk' && !humanConversation) {
      setSelectedElement(undefined);
    }
    setActiveHudPanel((currentPanel) => selectCampusHudPanel(currentPanel, tabId));
  };

  const closePanel = () => {
    setActiveHudPanel(defaultCampusHudPanel);
    setSelectedElement(undefined);
  };

  const openIssueDraft = (draft: CampusIssueDraftInput) => {
    setIssueDraft(draft);
    setSelectedElement(undefined);
    setActiveHudPanel('issues');
  };

  const conversationPartnerId =
    humanPlayer && humanConversation
      ? [...humanConversation.participants.keys()].find((playerId) => playerId !== humanPlayer.id)
      : undefined;
  const panelTitle =
    visiblePanel === 'metrics'
      ? 'Campus Status'
      : campusHudTabs.find((tab) => tab.id === visiblePanel)?.label ?? 'Campus';
  const panelContent = renderCampusHudPanel({
    visiblePanel,
    worldId,
    engineId,
    game,
    selectedElement,
    setSelectedElement,
    issueDraft,
    conversationPartnerId,
    onIssueDraftCreated: openIssueDraft,
    onIssueDraftConsumed: () => setIssueDraft(null),
    panelScrollViewRef,
    showTalkCloseButton: !humanConversation,
  });
  const talkPlayerId = selectedElement?.id ?? conversationPartnerId;
  const dialogueTitle = humanConversation ? 'Conversation' : 'Exploring campus';
  const showQuestTip = visiblePanel === 'none' && !selectedElement && !humanConversation;
  const firstQuestText = getFirstQuestText();

  return (
    <>
      {SHOW_DEBUG_UI && <DebugTimeManager timeManager={timeManager} width={200} height={100} />}
      <div
        className="relative mx-auto h-[min(74vh,880px)] min-h-[560px] w-full max-w-[1500px] overflow-hidden bg-brown-900 text-brown-100 game-frame"
        ref={gameWrapperRef}
      >
        <div className="absolute inset-0">
          <Stage width={width ?? 0} height={height ?? 0} options={{ backgroundColor: 0x7ab5ff }}>
            {/* Re-propagate context because contexts are not shared between renderers.
https://github.com/michalochman/react-pixi-fiber/issues/145#issuecomment-531549215 */}
            <ConvexProvider client={convex}>
              <PixiGame
                game={game}
                worldId={worldId}
                engineId={engineId}
                width={width ?? 0}
                height={height ?? 0}
                historicalTime={historicalTime}
                setSelectedElement={setSelectedElement}
              />
            </ConvexProvider>
          </Stage>
        </div>

        <div className="pointer-events-none absolute inset-0 z-10 rpg-stage-vignette" />

        {showQuestTip && (
          <div className="pointer-events-none absolute left-3 top-3 z-20 md:left-5 md:top-5">
            <div className="box rpg-quest-tip text-xs leading-tight text-brown-100 shadow-solid sm:text-sm">
              <div className="bg-brown-700 px-3 py-2">
                <p className="font-display tracking-wide text-white">{firstQuestText.title}</p>
                <p className="mt-1 text-brown-100">{firstQuestText.body}</p>
              </div>
            </div>
          </div>
        )}

        {(isJournalPanel || isMenuPanelOpen) && (
          <div className="pointer-events-none absolute inset-0 z-20 rpg-journal-backdrop" />
        )}

        {isJournalPanel && (
          <div className="pointer-events-none absolute inset-x-3 bottom-24 top-16 z-30 mx-auto flex max-w-5xl md:inset-x-6 md:bottom-28 md:top-24">
            <div className="pointer-events-auto flex w-full flex-col overflow-hidden rpg-journal-overlay text-brown-100">
              <div className="flex items-center justify-between gap-4 border-b-4 border-brown-900 bg-brown-700 px-4 py-3">
                <div>
                  <p className="text-[10px] uppercase tracking-[0.28em] text-amber-200">Campus Journal</p>
                  <h2 className="font-display text-3xl tracking-wider text-white shadow-solid">
                    {panelTitle}
                  </h2>
                </div>
                <PixelShellButton onClick={closePanel}>Close</PixelShellButton>
              </div>
              <div className="min-h-0 flex-1 overflow-y-auto p-4" ref={panelScrollViewRef}>
                {panelContent}
              </div>
            </div>
          </div>
        )}

        {isMenuPanelOpen && (
          <div className="pointer-events-none absolute inset-x-3 bottom-24 top-12 z-30 mx-auto flex max-w-lg md:bottom-28 md:top-16">
            <div className="pointer-events-auto flex w-full flex-col overflow-hidden rpg-journal-overlay text-brown-100">
              <div className="flex items-center justify-between gap-4 border-b-4 border-brown-900 bg-brown-700 px-4 py-3">
                <div>
                  <p className="text-[10px] uppercase tracking-[0.28em] text-amber-200">Campus Menu</p>
                  <h2 className="font-display text-3xl tracking-wider text-white shadow-solid">Menu</h2>
                </div>
                <PixelShellButton onClick={closePanel}>Close</PixelShellButton>
              </div>
              <div className="min-h-0 flex-1 overflow-y-auto p-4">
                <div className="grid gap-4">
                  <div className="box">
                  <div className="bg-brown-700 p-3 leading-tight">
                    <p className="text-[10px] uppercase tracking-[0.28em] text-amber-200">Profile</p>
                    <p className="font-display text-2xl tracking-wider text-white">{playerLabel}</p>
                    <p className="text-sm text-brown-100">
                      {townName} / {playerStatus}
                    </p>
                  </div>
                </div>
                  <div className="flex flex-wrap gap-3">
                    <InteractButton />
                    <MusicButton />
                    {onOpenHelp && (
                      <Button imgUrl={helpIcon} onClick={onOpenHelp}>
                        Help
                      </Button>
                    )}
                    <Button imgUrl={interactImg} onClick={() => setActiveHudPanel('metrics')}>
                      Campus Status
                    </Button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {isTalkPanelOpen && (
          <div className="pointer-events-auto absolute inset-x-3 bottom-24 z-20 mx-auto max-w-4xl md:bottom-28">
            <div className="rpg-dialogue-bar overflow-hidden text-brown-100 shadow-solid">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b-2 border-brown-900 bg-brown-700/80 px-4 py-3">
                <div>
                  <p className="text-[10px] uppercase tracking-[0.28em] text-amber-200">Talk</p>
                  <h2 className="font-display text-2xl tracking-wider text-white">{dialogueTitle}</h2>
                </div>
                {!talkPlayerId && !humanConversation && (
                  <PixelShellButton onClick={closePanel}>Close</PixelShellButton>
                )}
              </div>
              <div className="max-h-[44vh] overflow-y-auto p-4" ref={panelScrollViewRef}>
                {panelContent}
              </div>
            </div>
          </div>
        )}

        <nav className="pointer-events-auto absolute inset-x-2 bottom-3 z-40 mx-auto max-w-3xl md:inset-x-3 md:bottom-5">
          <div className="grid grid-cols-6 gap-1 border-4 border-brown-900 bg-brown-800/95 p-1 shadow-2xl sm:gap-2 sm:p-2">
            {campusHudTabs.map((tab) => {
              const active = visiblePanel === tab.id;
              return (
                <PixelShellButton
                  key={tab.id}
                  className="rpg-dock-button"
                  isActive={active}
                  testId={`campus-dock-${tab.id}`}
                  onClick={() => selectDockTab(tab.id)}
                >
                  {tab.label}
                </PixelShellButton>
              );
            })}
          </div>
        </nav>
      </div>
    </>
  );
}

function PixelShellButton({
  children,
  className,
  isActive = false,
  onClick,
  testId,
}: {
  children: ReactNode;
  className?: string;
  isActive?: boolean;
  onClick: () => void;
  testId?: string;
}) {
  return (
    <button
      className={clsx(
        'button text-white shadow-solid pointer-events-auto',
        isActive ? 'bg-brown-500' : 'bg-clay-700 hover:bg-clay-500',
        className,
      )}
      data-testid={testId}
      type="button"
      aria-pressed={isActive}
      onClick={onClick}
    >
      <span>{children}</span>
    </button>
  );
}

function renderCampusHudPanel({
  visiblePanel,
  worldId,
  engineId,
  game,
  selectedElement,
  setSelectedElement,
  issueDraft,
  conversationPartnerId,
  onIssueDraftCreated,
  onIssueDraftConsumed,
  panelScrollViewRef,
  showTalkCloseButton,
}: {
  visiblePanel: CampusHudPanel;
  worldId: Id<'worlds'>;
  engineId: Id<'engines'>;
  game: ServerGame;
  selectedElement?: { kind: 'player'; id: GameId<'players'> };
  setSelectedElement: (element?: { kind: 'player'; id: GameId<'players'> }) => void;
  issueDraft: CampusIssueDraftInput | null;
  conversationPartnerId?: GameId<'players'>;
  onIssueDraftCreated: (draft: CampusIssueDraftInput) => void;
  onIssueDraftConsumed: () => void;
  panelScrollViewRef: React.RefObject<HTMLDivElement>;
  showTalkCloseButton: boolean;
}): ReactNode {
  switch (visiblePanel) {
    case 'talk':
      return (
        <PlayerDetails
          worldId={worldId}
          engineId={engineId}
          game={game}
          playerId={selectedElement?.id ?? conversationPartnerId}
          setSelectedElement={setSelectedElement}
          scrollViewRef={panelScrollViewRef}
          showCloseButton={showTalkCloseButton}
          onIssueDraftCreated={onIssueDraftCreated}
        />
      );
    case 'issues':
      return (
        <CampusIssuesPanel
          worldId={worldId}
          game={game}
          className="mt-0"
          initialDraft={issueDraft}
          onDraftConsumed={onIssueDraftConsumed}
        />
      );
    case 'council':
      return <CampusCouncilPanel worldId={worldId} game={game} className="mt-0" />;
    case 'news':
      return <CampusNewsPanel className="mt-0" />;
    case 'metrics':
      return <CampusMetricsPanel className="mt-0" />;
    case 'menu':
    case 'none':
      return null;
  }
}
