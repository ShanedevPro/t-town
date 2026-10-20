import { GameConnectionNotice } from './game-shell/GameConnectionNotice';
import { clearFeedbackAccountDrafts } from './feedback/feedbackDraft';
import { resolvePanelEntry, type SignalStationTab } from './game-shell/signalStationNavigation';
import { TownDailyPanel } from './game-shell/TownDailyPanel';
import {
  TOWN_TODAY_PAVILION,
  advancePavilionVisit,
  type PavilionVisit,
} from '../../data/townTodayPavilion';
import { useDockHeight } from './game-shell/useDockHeight';
import { useBoardContacts } from './game-shell/BoardContacts';
import { usePartnerAnalytics } from './game-shell/usePartnerAnalytics';
import { useLocalCampusGame } from '../hooks/useLocalCampusGame';
import { clearGoldieDraft } from './goldie/storage';
import { GoldieGuide } from './goldie/GoldieGuide';
import { GoldiePortrait } from './goldie/GoldiePortrait';
import { GoldieContext, type GoldieContextValue } from './goldie/GoldieContext';
import { useGoldieQuestController as useGoldieController } from './goldie/useGoldieQuestController';
import { getGoldiePosition } from './goldie/position';
import { Stage } from '@pixi/react';
import { ConvexProvider, useConvex, useMutation, useQuery } from 'convex/react';
import { ReactNode, useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useElementSize } from 'usehooks-ts';
import { api } from '../../convex/_generated/api';
import { Id } from '../../convex/_generated/dataModel';
import { GameId } from '../../convex/aiTown/ids';
import { blockedWithPositions } from '../../convex/aiTown/movement';
import { DEFAULT_UNIVERSITY_ID, isUniversityOpenForEntry } from '../../convex/campus/config';
import { buildCampusNpcViews } from '../../convex/campus/npcViews';
import { CONVERSATION_DISTANCE, PATHFINDING_TIMEOUT } from '../../convex/constants';
import { type CampusNpcRole } from '../../data/campusResidents';

import { clearLocalCampusHandoffState } from '../localCampusState';
import { getOrCreateWorldJoinAttempt, type WorldJoinAttempt } from '../worldJoinAttempt';
import { classifyWorldEntryError } from '../worldEntryErrors';
import { ServerGame, useServerGameState } from '../hooks/serverGame';
import {
  createMovementRequestId,
  queryInputOutcome,
  sendInputForOutcome,
  waitForInputOutcome,
  type InputWaitOutcome,
} from '../hooks/sendInput';
import { useHistoricalTime } from '../hooks/useHistoricalTime';
import { useWorldHeartbeat } from '../hooks/useWorldHeartbeat';
import { logDevelopmentError, toUserFacingError } from '../userFacingErrors';
import { isSimulatedAuthEnabled } from '../simulatedAuth';
import PixiGame from './PixiGame';
import { type GameEntryHandoff } from './entry/EntryFlow';
import { normalizeGameShellLanguage } from './game-shell/copy';
import { BulletinPanel } from './game-shell/BulletinPanel';
import { type CampusIdentityArgs } from './game-shell/campusIdentity';
import { ContactsPanel } from './game-shell/ContactsPanel';

import { NpcPortrait } from './game-shell/CharacterPortrait';
import { ErrorBoundary, getErrorBoundaryCopy } from './ErrorBoundary';
import { SponsorPanel } from './game-shell/SponsorPanel';
import { SocialSquarePanel } from './game-shell/SocialSquarePanel';
import { socialAssetPath } from './game-shell/socialAssets';
import { AtmosphereControls } from './game-shell/AtmosphereControls';
import { getAtmosphereIcon } from './game-shell/atmosphere';
import { getCampusNightArtwork } from './game-shell/campusNightArtwork';
import type { AtmosphereMode, AtmospherePhase, AtmosphereVisual } from './game-shell/atmosphere';
import { PetPanel } from './pet-adventure/PetPanel';
import { clearIntroProgress } from './entry/intro/progress';
import {
  PET_METRO_APPROACH_CELLS,
  isNearMetro,
  isPetAdventureClientEnabled,
} from '../../data/petAdventure/game';
import { resolveSponsorBoardFeature } from './game-shell/sponsorBoard';
import { useCampusAtmosphere } from './game-shell/useCampusAtmosphere';
import { useSponsorCampaigns } from './game-shell/useSponsorCampaigns';
import { useSponsorRotation, type SponsorRotation } from './game-shell/useSponsorRotation';
import {
  decideSocialStationApproachProgress,
  getSocialStationApproachDestination,
  getSocialStationConfig,
  type SocialStationState,
} from './game-shell/socialStation';
import {
  decideNpcApproachProgress,
  distanceBetweenPositions,
  findNpcViewByPlayerId,
  getNpcConversationToWatch,
  getNpcApproachDestination,
  hasObservedNpcMoveCommand,
  shouldSubmitNpcStop,
  type CampusNpcView,
  type NpcInteractionState,
} from './game-shell/npcInteraction';
import {
  Badge,
  BrandMark,
  Icon,
  IconName,
  Info,
  Modal,
  ModalName,
  Pill,
  PixelButton,
  SelectPlayer,
  Tone,
} from './game-shell/shared';

export type GameShellMapContext = {
  inputBlocked?: boolean;
  worldId?: Id<'worlds'>;
  engineId?: Id<'engines'>;
  game?: ServerGame;
  historicalTime?: number;
  worldRunning?: boolean;
  goldieBusy?: boolean;
  goldieMarker?: '!' | '?' | null;
  width: number;
  height: number;
  selectedElement?: { kind: 'player'; id: GameId<'players'> };
  setSelectedElement: SelectPlayer;
  currentPlayerId?: GameId<'players'>;
  followPlayerId?: GameId<'players'>;
  cameraFollowRequest: number;
  onManualMove?: () => void;
  campusIdentityArgs?: CampusIdentityArgs;
  universityId: string;
  sponsorBoardEnabled?: boolean;
  onOpenSponsorBoard?: (campaignId?: string) => void;
  sponsorRotation?: SponsorRotation;
  atmosphereEnabled?: boolean;
  atmospherePhase?: AtmospherePhase;
  atmosphereVisual?: AtmosphereVisual;
  streetlightIntensity?: number;
  socialStationState?: SocialStationState;
  onSocialStationClick?: () => void;
  onOpenTownToday?: () => void;
  onOpenGoldie?: () => void;
  locateRequest?: number;
  locateGoldieRequest?: number;
  petCompanion?: { species: string; name: string; departing?: boolean; greeting?: boolean };
  onPetClick?: () => void;
  onPetMetroClick?: () => void;
  onPetDepartureComplete?: () => void;
};

export type GameShellMapRenderer = (context: GameShellMapContext) => ReactNode;

export type GameShellProps = {
  entryHandoff?: GameEntryHandoff;
  mapRenderer?: GameShellMapRenderer;
  onSignOut?: () => Promise<void> | void;
  onEditProfile?: () => void;
  onDeleteAccount?: () => Promise<void> | void;
};

type WorldEntryPhase =
  | 'loading'
  | 'waking'
  | 'joining'
  | 'delayed'
  | 'ready'
  | 'maintenance'
  | 'failed';

type PresenceMode = 'player' | 'observer';

type PendingJoinInput = {
  key: string;
  inputId: Id<'inputs'>;
};

type MoveInputResult = {
  inputId?: Id<'inputs'>;
  outcome: InputWaitOutcome<{
    movementRequestId?: string;
    resolvedDestination?: { x: number; y: number };
  }>;
};

type SocialStationApproachState =
  | { kind: 'idle' }
  | {
      kind: 'approaching';
      destination: { x: number; y: number };
      movePending: boolean;
      movementRequestId?: string;
    }
  | { kind: 'failed'; message: string };

type CampusNpcRosterState = {
  worldId?: Id<'worlds'>;
  status: 'loading' | 'ready' | 'error';
  views: readonly CampusNpcView[];
};

export default function GameShell({
  entryHandoff,
  mapRenderer,
  onSignOut,
  onEditProfile,
  onDeleteAccount,
}: GameShellProps) {
  const { t, i18n } = useTranslation();
  const convex = useConvex();
  const [gameWrapperRef, { width, height }] = useElementSize();
  const [modal, setModalState] = useState<ModalName>(null);
  const [signalTab, setSignalTab] = useState<SignalStationTab>('discover');
  const setModal = useCallback((destination: ModalName) => {
    const entry = resolvePanelEntry(destination);
    if (entry.signalTab) setSignalTab(entry.signalTab);
    setModalState(entry.modal);
  }, []);
  useEffect(() => {
    if (modal === 'issues' || modal === 'council' || modal === 'campusOverview') setModal(null);
  }, [modal]);
  const [petMetroApproaching, setPetMetroApproaching] = useState(false);
  const [petHomeRequest, setPetHomeRequest] = useState(0);
  const [introCompanionOnboarding, setIntroCompanionOnboarding] = useState(
    Boolean(entryHandoff?.openCompanionOnboarding),
  );
  const introCompanionOpened = useRef(false);
  const [petPreparationRequest, setPetPreparationRequest] = useState(0);
  const [goldieOpenRequest, setGoldieOpenRequest] = useState(0);
  const goldieApiRef = useRef<GoldieContextValue | null>(null);
  const manualGoldieMove = useRef<{ x: number; y: number; requestId?: string } | null>(null);
  const goldieApproachGeneration = useRef(0);
  const [goldieApproach, setGoldieApproach] = useState<SocialStationApproachState>({
    kind: 'idle',
  });
  const cancelGoldieApproach = useCallback(() => {
    goldieApproachGeneration.current += 1;
    setGoldieApproach({ kind: 'idle' });
  }, []);
  const [goldieLocateRequest, setGoldieLocateRequest] = useState(0);
  const [locateGoldieRequest, setLocateGoldieRequest] = useState(0);
  const [selectedElement, setSelectedElement] = useState<{
    kind: 'player';
    id: GameId<'players'>;
  }>();
  const [studentContact, setStudentContact] = useState<{
    threadId: Id<'campusSocialThreads'>;
    draft?: string;
  }>();
  useEffect(() => {
    if (modal !== 'contacts') setStudentContact(undefined);
  }, [modal]);
  const [selectedContactRole, setSelectedContactRole] = useState<CampusNpcRole>('resident:jiahao');
  const [observedConversationId, setObservedConversationId] = useState<GameId<'conversations'>>();
  useEffect(() => {
    if (modal !== 'contacts') setObservedConversationId(undefined);
  }, [modal]);

  const [toast, setToast] = useState('');
  const [entryPhase, setEntryPhase] = useState<WorldEntryPhase>('loading');
  const [presenceMode, setPresenceMode] = useState<PresenceMode>('player');
  const [entryError, setEntryError] = useState('');
  const [entryAttempt, setEntryAttempt] = useState(0);
  const [joinInput, setJoinInput] = useState<PendingJoinInput | null>(null);
  const [interaction, setInteraction] = useState<NpcInteractionState>({ kind: 'idle' });
  const [socialStationApproach, setSocialStationApproach] = useState<SocialStationApproachState>({
    kind: 'idle',
  });
  const [signingOut, setSigningOut] = useState(false);
  const [deletingAccount, setDeletingAccount] = useState(false);
  const toastTimer = useRef<number | null>(null);
  const joinAttemptRef = useRef<WorldJoinAttempt | null>(null);
  const approachGenerationRef = useRef(0);
  const activeApproachGenerationRef = useRef<number | null>(null);
  const openingChatGenerationRef = useRef<number | null>(null);
  const lastStoppedApproachGenerationRef = useRef(-1);
  const socialStationApproachGenerationRef = useRef(0);

  const playableUniversityId = entryHandoff?.campusId ?? DEFAULT_UNIVERSITY_ID;
  const campusIdentityArgs = useMemo<CampusIdentityArgs>(() => {
    if (isSimulatedAuthEnabled() && entryHandoff?.profile) {
      return {
        simulatedEmail: entryHandoff.profile.verifiedEmail,
        tokenIdentifier: entryHandoff.profile.tokenIdentifier,
      };
    }
    return {};
  }, [entryHandoff?.profile?.tokenIdentifier, entryHandoff?.profile?.verifiedEmail]);
  const universityId = playableUniversityId;
  const language = normalizeGameShellLanguage(i18n.resolvedLanguage);
  const atmosphere = useCampusAtmosphere(import.meta.env.VITE_TTOWN_MAP_ATMOSPHERE);
  const sponsorBoardEnabled = resolveSponsorBoardFeature(import.meta.env.VITE_TTOWN_SPONSOR_BOARD);
  const petAdventureEnabled = isPetAdventureClientEnabled(import.meta.env.VITE_TTOWN_PET_ADVENTURE);
  const sponsorCampaignState = useSponsorCampaigns(
    language,
    sponsorBoardEnabled,
    campusIdentityArgs,
  );
  const sponsorRotation = useSponsorRotation(
    sponsorCampaignState,
    sponsorBoardEnabled && resolveSponsorBoardFeature(import.meta.env.VITE_TTOWN_SPONSOR_ROTATION),
  );
  const [selectedSponsorId, setSelectedSponsorId] = useState<string>();
  useEffect(() => {
    if (modal !== 'sponsors') setSelectedSponsorId(undefined);
  }, [modal]);
  const boardContact = useBoardContacts(language, sponsorBoardEnabled && modal === 'sponsors');
  const partnerAnalytics = usePartnerAnalytics(sponsorBoardEnabled, modal === 'sponsors', language);
  const currentProfile = useQuery(api.campus.getCurrentStudentProfile, {
    universityId: playableUniversityId,
    ...campusIdentityArgs,
  });
  const forumUnread =
    useQuery(api.campusForum.unreadCount, currentProfile ? campusIdentityArgs : 'skip') ?? 0;
  const campusTown = useQuery(api.campus.getUniversityTown, {
    universityId,
    ...campusIdentityArgs,
  });
  const worldStatus = useQuery(api.world.worldStatusForUniversity, {
    universityId,
    ...campusIdentityArgs,
  });
  const [signalClock, setSignalClock] = useState(0);
  useEffect(() => {
    const timer = window.setInterval(() => setSignalClock((n) => n + 1), 60000);
    return () => clearInterval(timer);
  }, []);
  const socialStationState = useQuery(
    api.campusDiscovery.stationState,
    currentProfile ? { ...campusIdentityArgs, refreshKey: signalClock } : 'skip',
  );
  const petHome = useQuery(
    api.petAdventure.getCompanion,
    petAdventureEnabled ? campusIdentityArgs : 'skip',
  );
  const worldId = worldStatus?.worldId;
  const engineId = worldStatus?.engineId;
  const { game: serverGame, worldState } = useServerGameState(worldId, campusIdentityArgs);
  const personalMode = worldState?.personalMode === true;
  const game = useLocalCampusGame(
    serverGame,
    currentProfile,
    personalMode && worldStatus?.status !== 'stoppedByDeveloper',
    worldId,
  );
  const localMovement = game?.localMovement;
  const npcRoster = useCampusNpcRoster(serverGame, universityId);
  const npcViews = npcRoster.views;
  const joinWorld = useMutation(api.world.joinWorld);
  const leaveWorld = useMutation(api.world.leaveWorld);
  const startPrivateSession = useMutation(api.campusNpcChats.startSession);
  const endPrivateSession = useMutation(api.campusNpcChats.endSession);
  const prepareAccountDeletion = useMutation(api.campusAccountDeletion.prepareAccountDeletion);
  const cancelPreparedAccountDeletion = useMutation(
    api.campusAccountDeletion.cancelPreparedAccountDeletion,
  );
  const { historicalTime } = useHistoricalTime(worldState?.engine);

  const currentPlayerId = game?.currentPlayerId;
  const currentPlayer = currentPlayerId ? game?.world.players.get(currentPlayerId) : undefined;
  const nearPetMetro = Boolean(currentPlayer && isNearMetro(currentPlayer.position));
  const hasRecentWorldActivity = useWorldHeartbeat(
    worldId, currentPlayerId, campusIdentityArgs, presenceMode === 'observer',
  );

  const hasNewBulletin = false;
  const townName = getTownName(campusTown);

  const showToast = useCallback((message: string) => {
    setToast(message);
    if (toastTimer.current) {
      window.clearTimeout(toastTimer.current);
    }
    toastTimer.current = window.setTimeout(() => setToast(''), 2200);
  }, []);
  const noticedPetReturn = useRef<string>();
  const homeCompanion = useRef<{ species: string; name: string }>();
  const [departingCompanion, setDepartingCompanion] = useState<{ species: string; name: string }>();
  const [petGreeting, setPetGreeting] = useState(false);
  useEffect(() => {
    homeCompanion.current = undefined;
    noticedPetReturn.current = undefined;
    setDepartingCompanion(undefined);
    setPetGreeting(false);
  }, [currentProfile?._id]);
  useEffect(() => {
    if (!petHome?.enabled || petHome.pet?.adoptionStatus !== 'named') return;
    if (!petHome.activeTrip) {
      homeCompanion.current = { species: petHome.pet.species, name: petHome.pet.name };
      return;
    }
    if (!homeCompanion.current) return; // Reloading an away pet is not a new departure.
    setDepartingCompanion(homeCompanion.current);
    homeCompanion.current = undefined;
  }, [
    currentProfile?._id,
    petHome?.enabled && petHome.pet?.adoptionStatus,
    petHome?.enabled && petHome.activeTrip?._id,
  ]);
  useEffect(() => {
    if (
      petHome?.enabled &&
      petHome.unreadReturn &&
      noticedPetReturn.current !== petHome.unreadReturn
    ) {
      noticedPetReturn.current = petHome.unreadReturn;
      const key = `ttown.pet-reunion.v1:${import.meta.env.VITE_CONVEX_URL}:${currentProfile?._id}`;
      try {
        if (localStorage.getItem(key) === petHome.unreadReturn) return;
        localStorage.setItem(key, petHome.unreadReturn);
      } catch {
        /* Storage-disabled browsers still receive one notice per visit. */
      }
      setPetGreeting(true);
      showToast(
        i18n.resolvedLanguage?.startsWith('zh')
          ? '宠物回来了，旅行日志已保存。'
          : 'Your pet is home. A new travel journal is ready.',
      );
    }
  }, [petHome, currentProfile?._id, showToast, i18n.resolvedLanguage]);
  useEffect(() => {
    if (!petGreeting) return;
    const timer = window.setTimeout(() => setPetGreeting(false), 1400);
    return () => window.clearTimeout(timer);
  }, [petGreeting]);

  const safeErrorMessage = useCallback(
    (error: unknown, fallback: string, scope: string) => {
      logDevelopmentError(scope, error);
      return toUserFacingError(error, {
        fallback,
        language: i18n.resolvedLanguage,
      }).message;
    },
    [i18n.resolvedLanguage],
  );

  useEffect(() => {
    if (signingOut || currentProfile === undefined || worldStatus === undefined) {
      return;
    }
    if (!worldStatus) {
      setEntryPhase('failed');
      setEntryError(t('gameShell.entry.worldMissing'));
      return;
    }
    if (worldStatus.status === 'stoppedByDeveloper') {
      setEntryPhase('maintenance');
      setEntryError('');
      return;
    }
    if (worldState === undefined) {
      return;
    }
    if (personalMode) {
      joinAttemptRef.current = null;
      setJoinInput(null);
      setPresenceMode('player');
      setEntryPhase(!currentProfile ? 'failed' : currentPlayerId ? 'ready' : 'loading');
      setEntryError(!currentProfile ? t('gameShell.toasts.needProfile') : '');
      return;
    }
    if (currentPlayerId) {
      joinAttemptRef.current = null;
      setJoinInput(null);
      setEntryPhase('ready');
      setPresenceMode('player');
      setEntryError('');
      return;
    }
    // An expired idle player must not silently rejoin and keep the shared engine awake.
    // Keep the saved map visible; the next real input resumes the ordinary join path.
    if (!hasRecentWorldActivity) {
      joinAttemptRef.current = null;
      setJoinInput(null);
      setEntryPhase('ready');
      setEntryError('');
      return;
    }
    if (presenceMode === 'observer') {
      setEntryPhase('ready');
      setEntryError('');
      return;
    }
    if (!currentProfile) {
      setEntryPhase('failed');
      setEntryError(t('gameShell.toasts.needProfile'));
      return;
    }

    const attemptKey = `${worldStatus.worldId}:${currentProfile._id}:${entryAttempt}`;
    if (joinInput) {
      if (joinInput.key !== attemptKey) {
        joinAttemptRef.current = null;
        setJoinInput(null);
      }
      return;
    }

    setEntryPhase(worldStatus.status === 'inactive' ? 'waking' : 'joining');
    const { attempt, started } = getOrCreateWorldJoinAttempt(
      joinAttemptRef.current,
      attemptKey,
      async () => {
        const inputId = await joinWorld({
          worldId: worldStatus.worldId,
          universityId,
          ...campusIdentityArgs,
        });
        if (!inputId) return;
        setJoinInput({ key: attemptKey, inputId });
        const outcome = await waitForInputOutcome(
          convex,
          inputId,
          PATHFINDING_TIMEOUT,
          campusIdentityArgs,
        );
        if (outcome.status === 'pending') {
          setEntryPhase('delayed');
          setEntryError(t('gameShell.entry.delayed'));
        }
      },
    );
    joinAttemptRef.current = attempt;
    if (!started) return;

    void attempt.promise.catch(async (error) => {
      if (joinAttemptRef.current?.key !== attemptKey) return;
      joinAttemptRef.current = null;
      setJoinInput(null);
      try {
        const latestStatus = await convex
          .query(api.world.worldStatusForUniversity, {
            universityId,
            ...campusIdentityArgs,
          })
          .catch(() => null);
        if (latestStatus?.status === 'stoppedByDeveloper') {
          setEntryPhase('maintenance');
          setEntryError('');
          return;
        }
        logDevelopmentError('world-entry', error);
        const classifiedError = classifyWorldEntryError(error, {
          fallback: t('gameShell.toasts.enterCampusFailed'),
          language: i18n.resolvedLanguage,
        });
        if (classifiedError.kind === 'maintenance') {
          setEntryPhase('maintenance');
          setEntryError('');
          return;
        }
        if (classifiedError.kind === 'capacity') {
          setPresenceMode('observer');
          setEntryPhase('ready');
          setEntryError('');
          return;
        }
        setEntryPhase('failed');
        setEntryError(
          classifiedError.kind === 'timeout'
            ? t('gameShell.entry.timeout')
            : classifiedError.message || t('gameShell.toasts.enterCampusFailed'),
        );
      } catch {
        setEntryPhase('failed');
        setEntryError(t('gameShell.toasts.enterCampusFailed'));
      }
    });
  }, [
    campusIdentityArgs,
    convex,
    currentPlayerId,
    currentProfile,
    hasRecentWorldActivity,
    personalMode,
    entryAttempt,
    i18n.resolvedLanguage,
    joinInput,
    joinWorld,
    presenceMode,
    signingOut,
    t,
    universityId,
    worldStatus,
    worldState,
  ]);

  const [cameraFollowRequest, requestCameraFollow] = useState(0);
  const sendMoveTo = useCallback(
    async (
      destination: { x: number; y: number } | null,
      approachTargetPlayerId?: GameId<'players'>,
      ignoreNpcCollisions?: boolean,
      owner?: 'goldie',
    ): Promise<MoveInputResult> => {
      // A new movement owner invalidates both the old card and its delayed result.
      if (owner !== 'goldie') cancelGoldieApproach();
      if (!engineId || !currentPlayerId) {
        throw new Error(t('gameShell.contacts.playerNotReady'));
      }
      if (destination) requestCameraFollow((request) => request + 1);
      if (localMovement) {
        return {
          outcome: {
            status: 'completed',
            value: localMovement.moveTo(destination, approachTargetPlayerId, ignoreNpcCollisions),
          },
        };
      }
      const movementRequestId = createMovementRequestId();
      return await sendInputForOutcome(
        convex,
        engineId,
        'moveTo',
        {
          playerId: currentPlayerId,
          destination,
          approachTargetPlayerId,
          ignoreNpcCollisions,
          movementRequestId,
        },
        PATHFINDING_TIMEOUT,
        campusIdentityArgs,
      );
    },
    [campusIdentityArgs, cancelGoldieApproach, convex, currentPlayerId, engineId, localMovement, t],
  );

  const submitNpcStopOnce = useCallback(
    (generation: number) => {
      if (!shouldSubmitNpcStop(lastStoppedApproachGenerationRef.current, generation)) {
        return;
      }
      lastStoppedApproachGenerationRef.current = generation;
      void sendMoveTo(null).catch(() => undefined);
    },
    [sendMoveTo],
  );

  const stopNpcApproach = useCallback(
    (nextState: NpcInteractionState = { kind: 'idle' }) => {
      const generation = activeApproachGenerationRef.current;
      const shouldStopMovement =
        interaction.kind === 'approaching' ||
        (interaction.kind === 'failed' && Boolean(interaction.pendingInputId));
      activeApproachGenerationRef.current = null;
      approachGenerationRef.current += 1;
      openingChatGenerationRef.current = null;
      setInteraction(nextState);
      if (shouldStopMovement && generation !== null && currentPlayerId && engineId) {
        submitNpcStopOnce(generation);
      }
    },
    [currentPlayerId, engineId, interaction.kind, submitNpcStopOnce],
  );

  const failNpcApproach = useCallback(
    (npc: CampusNpcView, message: string) => {
      const generation = activeApproachGenerationRef.current;
      activeApproachGenerationRef.current = null;
      approachGenerationRef.current += 1;
      openingChatGenerationRef.current = null;
      setInteraction({ kind: 'failed', npc, message });
      if (generation !== null) {
        submitNpcStopOnce(generation);
      }
      showToast(message);
    },
    [showToast, submitNpcStopOnce],
  );

  const settleNpcMove = useCallback(
    (
      npc: CampusNpcView,
      destination: { x: number; y: number },
      generation: number,
      result: MoveInputResult,
    ) => {
      if (approachGenerationRef.current !== generation) return;
      if (result.outcome.status === 'pending') {
        const message = t('gameShell.contacts.movementDelayed');
        setInteraction({
          kind: 'failed',
          npc,
          message,
          pendingInputId: result.outcome.inputId,
          destination,
        });
        showToast(message);
        return;
      }
      const { movementRequestId, resolvedDestination } = result.outcome.value;
      if (!movementRequestId) {
        failNpcApproach(npc, t('gameShell.contacts.approachFailed'));
        return;
      }
      setInteraction((current) =>
        current.kind === 'approaching' && current.npc.playerId === npc.playerId
          ? {
              ...current,
              destination: resolvedDestination ?? destination,
              movePending: false,
              movementRequestId,
            }
          : current,
      );
    },
    [failNpcApproach, showToast, t],
  );

  const approachDestinationFor = useCallback(
    (npc: CampusNpcView) => {
      if (!game || !currentPlayerId) return undefined;
      const player = game.world.players.get(currentPlayerId);
      const target = game.world.players.get(npc.playerId);
      if (!player || !target) return undefined;
      return getNpcApproachDestination({
        npcPosition: target.position,
        playerPosition: player.position,
        isWorldBlocked: (position) => blockedWithPositions(position, [], game.worldMap) !== null,
        occupiedPositions: [...game.world.players.values()]
          .filter((candidate) => candidate.id !== currentPlayerId && candidate.id !== npc.playerId)
          .map((candidate) => candidate.position),
      });
    },
    [currentPlayerId, game],
  );

  const beginNpcApproach = useCallback(
    (npc: CampusNpcView, keepContactsOpen = false) => {
      cancelGoldieApproach();
      setObservedConversationId(undefined);
      if (
        presenceMode === 'observer' &&
        entryPhase === 'ready' &&
        game &&
        worldId &&
        game.world.players.has(npc.playerId)
      ) {
        const generation = approachGenerationRef.current + 1;
        approachGenerationRef.current = generation;
        setSelectedContactRole(npc.role);
        setSelectedElement({ kind: 'player', id: npc.playerId });
        if (!keepContactsOpen) setModal(null);
        setInteraction({
          kind: 'approaching',
          npc,
          destination: game.world.players.get(npc.playerId)!.position,
          movePending: false,
        });
        void startPrivateSession({
          worldId,
          universityId,
          npcRole: npc.role,
          targetPlayerId: npc.playerId,
          language: normalizeGameShellLanguage(i18n.resolvedLanguage),
          ...campusIdentityArgs,
        })
          .then(() => {
            if (approachGenerationRef.current !== generation) return;
            setInteraction({ kind: 'idle' });
            setModal('contacts');
          })
          .catch((error) => {
            if (approachGenerationRef.current !== generation) return;
            failNpcApproach(
              npc,
              safeErrorMessage(error, t('gameShell.contacts.startFailed'), 'npc-observer-session'),
            );
          });
        return;
      }
      if (
        entryPhase !== 'ready' ||
        !game ||
        !currentPlayerId ||
        !game.world.players.has(npc.playerId)
      ) {
        failNpcApproach(npc, t('gameShell.contacts.playerNotReady'));
        return;
      }
      const player = game.world.players.get(currentPlayerId)!;
      const target = game.world.players.get(npc.playerId)!;
      const alreadyNearby =
        distanceBetweenPositions(player.position, target.position) < CONVERSATION_DISTANCE;
      const destination = alreadyNearby ? undefined : approachDestinationFor(npc);
      if (!alreadyNearby && !destination) {
        failNpcApproach(npc, t('gameShell.contacts.noApproachPath'));
        return;
      }

      const generation = approachGenerationRef.current + 1;
      approachGenerationRef.current = generation;
      activeApproachGenerationRef.current = destination ? generation : null;
      openingChatGenerationRef.current = null;
      setSelectedContactRole(npc.role);
      setSelectedElement({ kind: 'player', id: npc.playerId });
      if (!keepContactsOpen) setModal(null);
      setInteraction({
        kind: 'approaching',
        npc,
        destination: destination ?? target.position,
        movePending: Boolean(destination),
      });

      if (!destination) return;
      void sendMoveTo(destination, npc.playerId)
        .then((result) => {
          settleNpcMove(npc, destination, generation, result);
        })
        .catch((error) => {
          if (approachGenerationRef.current !== generation) return;
          failNpcApproach(
            npc,
            safeErrorMessage(error, t('gameShell.contacts.approachFailed'), 'npc-approach'),
          );
        });
    },
    [
      approachDestinationFor,
      cancelGoldieApproach,
      currentPlayerId,
      entryPhase,
      failNpcApproach,
      game,
      i18n.resolvedLanguage,
      interaction.kind,
      campusIdentityArgs,
      presenceMode,
      safeErrorMessage,
      sendMoveTo,
      settleNpcMove,
      startPrivateSession,
      t,
      universityId,
      worldId,
    ],
  );

  useEffect(() => {
    if (interaction.kind !== 'approaching' || !game || !currentPlayerId || !worldId) return;
    const player = game.world.players.get(currentPlayerId);
    const target = game.world.players.get(interaction.npc.playerId);
    if (!player || !target) {
      failNpcApproach(interaction.npc, t('gameShell.contacts.npcUnavailable'));
      return;
    }
    if (!hasObservedNpcMoveCommand(player.lastMovementRequestId, interaction.movementRequestId)) {
      return;
    }
    const generation = approachGenerationRef.current;
    const progress = decideNpcApproachProgress({
      playerPosition: player.position,
      npcPosition: target.position,
      destination: interaction.destination,
      movePending: interaction.movePending,
      hasPathfinding: Boolean(player.pathfinding),
    });
    if (progress === 'talk') {
      if (openingChatGenerationRef.current === generation) return;
      openingChatGenerationRef.current = generation;
      submitNpcStopOnce(generation);
      void startPrivateSession({
        worldId,
        universityId,
        npcRole: interaction.npc.role,
        targetPlayerId: interaction.npc.playerId,
        language: normalizeGameShellLanguage(i18n.resolvedLanguage),
        ...campusIdentityArgs,
      })
        .then((sessionId) => {
          if (approachGenerationRef.current !== generation) {
            void endPrivateSession({ sessionId, ...campusIdentityArgs }).catch(() => undefined);
            return;
          }
          setInteraction({ kind: 'idle' });
          activeApproachGenerationRef.current = null;
          setSelectedContactRole(interaction.npc.role);
          setModal('contacts');
        })
        .catch((error) => {
          if (approachGenerationRef.current !== generation) return;
          failNpcApproach(
            interaction.npc,
            safeErrorMessage(error, t('gameShell.contacts.startFailed'), 'npc-session'),
          );
        });
      return;
    }

    if (progress === 'wait') {
      return;
    }

    if (progress === 'retarget') {
      const destination = approachDestinationFor(interaction.npc);
      if (!destination) {
        failNpcApproach(interaction.npc, t('gameShell.contacts.noApproachPath'));
        return;
      }
      if (
        destination.x === interaction.destination.x &&
        destination.y === interaction.destination.y
      ) {
        failNpcApproach(interaction.npc, t('gameShell.contacts.routeBlocked'));
        return;
      }
      setInteraction({
        ...interaction,
        destination,
        movePending: true,
        movementRequestId: undefined,
      });
      void sendMoveTo(destination, interaction.npc.playerId)
        .then((result) => {
          settleNpcMove(interaction.npc, destination, generation, result);
        })
        .catch((error) => {
          if (approachGenerationRef.current !== generation) return;
          failNpcApproach(
            interaction.npc,
            safeErrorMessage(error, t('gameShell.contacts.approachFailed'), 'npc-retarget'),
          );
        });
      return;
    }

    if (player.pathfinding) {
      return;
    }

    failNpcApproach(interaction.npc, t('gameShell.contacts.routeBlocked'));
  }, [
    approachDestinationFor,
    campusIdentityArgs,
    currentPlayerId,
    endPrivateSession,
    failNpcApproach,
    game,
    i18n.resolvedLanguage,
    interaction,
    safeErrorMessage,
    sendMoveTo,
    settleNpcMove,
    startPrivateSession,
    submitNpcStopOnce,
    t,
    universityId,
    worldId,
  ]);

  const retryNpcApproach = useCallback(
    (failure: Extract<NpcInteractionState, { kind: 'failed' }>) => {
      if (!failure.pendingInputId || !failure.destination) {
        beginNpcApproach(failure.npc);
        return;
      }
      const expectedGeneration = approachGenerationRef.current;
      void queryInputOutcome<{
        movementRequestId?: string;
        resolvedDestination?: { x: number; y: number };
      }>(convex, failure.pendingInputId, campusIdentityArgs)
        .then((outcome) => {
          if (approachGenerationRef.current !== expectedGeneration) return;
          if (outcome.status === 'pending') {
            showToast(t('gameShell.contacts.movementDelayed'));
            return;
          }
          if (!outcome.value.movementRequestId) {
            failNpcApproach(failure.npc, t('gameShell.contacts.approachFailed'));
            return;
          }
          const generation = expectedGeneration + 1;
          approachGenerationRef.current = generation;
          activeApproachGenerationRef.current = generation;
          openingChatGenerationRef.current = null;
          setInteraction({
            kind: 'approaching',
            npc: failure.npc,
            destination: outcome.value.resolvedDestination ?? failure.destination!,
            movePending: false,
            movementRequestId: outcome.value.movementRequestId,
          });
        })
        .catch((error) => {
          if (approachGenerationRef.current !== expectedGeneration) return;
          failNpcApproach(
            failure.npc,
            safeErrorMessage(error, t('gameShell.contacts.approachFailed'), 'npc-retry'),
          );
        });
    },
    [beginNpcApproach, campusIdentityArgs, convex, failNpcApproach, safeErrorMessage, showToast, t],
  );

  const cancelSocialStationApproach = useCallback(() => {
    socialStationApproachGenerationRef.current += 1;
    setSocialStationApproach({ kind: 'idle' });
  }, []);

  const beginSocialStationApproach = useCallback(() => {
    cancelGoldieApproach();
    if (entryPhase !== 'ready' || !game || !currentPlayerId) {
      showToast(t('gameShell.contacts.playerNotReady'));
      return;
    }
    const player = game.world.players.get(currentPlayerId);
    if (!player) {
      showToast(t('gameShell.contacts.playerNotReady'));
      return;
    }
    const station = getSocialStationConfig(universityId);
    const progress = decideSocialStationApproachProgress({
      playerPosition: player.position,
      targetPosition: station.tile,
      interactionRadius: station.interactionRadius,
      movePending: false,
      hasPathfinding: Boolean(player.pathfinding),
    });
    if (progress === 'open') {
      if (player.pathfinding) void sendMoveTo(null).catch(() => undefined);
      setSocialStationApproach({ kind: 'idle' });
      setModal('socialSquare');
      return;
    }
    const npcPlayerIds = new Set([...game.world.agents.values()].map((agent) => agent.playerId));
    const occupiedPositions = [...game.world.players.values()]
      .filter((candidate) => candidate.id !== currentPlayerId && !npcPlayerIds.has(candidate.id))
      .map((candidate) => candidate.position);
    const destination = getSocialStationApproachDestination({
      station,
      playerPosition: player.position,
      isPositionAvailable: (position) =>
        blockedWithPositions(position, occupiedPositions, game.worldMap) === null,
    });
    if (!destination) {
      const message = t('gameShell.socialSquare.routeBlocked');
      setSocialStationApproach({ kind: 'failed', message });
      showToast(message);
      return;
    }

    const generation = socialStationApproachGenerationRef.current + 1;
    socialStationApproachGenerationRef.current = generation;
    activeApproachGenerationRef.current = null;
    approachGenerationRef.current += 1;
    openingChatGenerationRef.current = null;
    setInteraction({ kind: 'idle' });
    setSelectedElement(undefined);
    setModal(null);
    setSocialStationApproach({
      kind: 'approaching',
      destination,
      movePending: true,
    });
    void sendMoveTo(destination, undefined, true)
      .then((result) => {
        if (socialStationApproachGenerationRef.current !== generation) return;
        if (result.outcome.status === 'pending') {
          const message = t('gameShell.socialSquare.movementDelayed');
          setSocialStationApproach({ kind: 'failed', message });
          showToast(message);
          return;
        }
        const movementRequestId = result.outcome.value.movementRequestId;
        if (!movementRequestId) {
          const message = t('gameShell.socialSquare.approachFailed');
          setSocialStationApproach({ kind: 'failed', message });
          showToast(message);
          return;
        }
        setSocialStationApproach({
          kind: 'approaching',
          destination: result.outcome.value.resolvedDestination ?? destination,
          movePending: false,
          movementRequestId,
        });
      })
      .catch((error) => {
        if (socialStationApproachGenerationRef.current !== generation) return;
        const message = safeErrorMessage(
          error,
          t('gameShell.socialSquare.approachFailed'),
          'social-station-approach',
        );
        setSocialStationApproach({ kind: 'failed', message });
        showToast(message);
      });
  }, [
    cancelGoldieApproach,
    currentPlayerId,
    entryPhase,
    game,
    safeErrorMessage,
    sendMoveTo,
    showToast,
    t,
    universityId,
  ]);

  useEffect(() => {
    if (socialStationApproach.kind !== 'approaching' || !game || !currentPlayerId) return;
    const player = game.world.players.get(currentPlayerId);
    if (!player) return;
    if (
      socialStationApproach.movementRequestId &&
      !hasObservedNpcMoveCommand(
        player.lastMovementRequestId,
        socialStationApproach.movementRequestId,
      )
    ) {
      return;
    }
    const station = getSocialStationConfig(universityId);
    const progress = decideSocialStationApproachProgress({
      playerPosition: player.position,
      targetPosition: station.tile,
      interactionRadius: station.interactionRadius,
      movePending: socialStationApproach.movePending,
      hasPathfinding: Boolean(player.pathfinding),
    });
    if (progress === 'wait') return;
    if (progress === 'open') {
      socialStationApproachGenerationRef.current += 1;
      setSocialStationApproach({ kind: 'idle' });
      setModal('socialSquare');
      return;
    }
    const message = t('gameShell.socialSquare.routeBlocked');
    socialStationApproachGenerationRef.current += 1;
    setSocialStationApproach({ kind: 'failed', message });
    showToast(message);
  }, [currentPlayerId, game, showToast, socialStationApproach, t, universityId]);

  const selectMapElement = useCallback<SelectPlayer>(
    (element) => {
      setSelectedElement(element);
      if (!element) return;
      cancelSocialStationApproach();
      const npc = findNpcViewByPlayerId(npcViews, element.id);
      if (npc) {
        cancelGoldieApproach();
        const conversationId = game && getNpcConversationToWatch(game.world, npc.playerId);
        if (conversationId) {
          const player = currentPlayerId ? game?.world.players.get(currentPlayerId) : undefined;
          if (player?.pathfinding) void sendMoveTo(null).catch(() => undefined);
          stopNpcApproach();
          setSelectedContactRole(npc.role);
          setObservedConversationId(conversationId);
          setModal('contacts');
          return;
        }
        beginNpcApproach(npc);
      }
    },
    [
      beginNpcApproach,
      cancelGoldieApproach,
      cancelSocialStationApproach,
      currentPlayerId,
      game,
      sendMoveTo,
      npcViews,
      stopNpcApproach,
    ],
  );

  const cancelApproachForManualMove = useCallback(() => {
    cancelGoldieApproach();
    const player = currentPlayerId ? game?.world.players.get(currentPlayerId) : undefined;
    if (player && !goldieApiRef.current?.quests?.state.facts.includes('moved')) {
      manualGoldieMove.current = { ...player.position, requestId: player.lastMovementRequestId };
    }
    if (interaction.kind !== 'idle') {
      activeApproachGenerationRef.current = null;
      approachGenerationRef.current += 1;
      openingChatGenerationRef.current = null;
      setInteraction({ kind: 'idle' });
    }
    if (socialStationApproach.kind !== 'idle') {
      cancelSocialStationApproach();
    }
  }, [
    cancelGoldieApproach,
    cancelSocialStationApproach,
    interaction.kind,
    socialStationApproach.kind,
    currentPlayerId,
    game,
  ]);

  const handleSignOut = useCallback(async () => {
    if (signingOut) return;
    setSigningOut(true);
    stopNpcApproach();
    cancelSocialStationApproach();
    setModal(null);
    clearLocalCampusHandoffState();
    if (worldId && currentPlayerId && !personalMode) {
      void leaveWorld({ worldId, ...campusIdentityArgs }).catch(() => undefined);
    }
    if (currentProfile) clearFeedbackAccountDrafts(currentProfile._id);
    await onSignOut?.();
  }, [
    campusIdentityArgs,
    cancelSocialStationApproach,
    currentPlayerId,
    currentProfile,
    leaveWorld,
    onSignOut,
    personalMode,
    signingOut,
    stopNpcApproach,
    worldId,
  ]);

  const handleEditProfile = useCallback(async () => {
    setSigningOut(true);
    stopNpcApproach();
    cancelSocialStationApproach();
    setModal(null);
    try {
      if (worldId && currentPlayerId && !personalMode) {
        await leaveWorld({ worldId, ...campusIdentityArgs });
      }
    } catch {
      // The profile editor remains available if leaving the live world cannot complete.
    } finally {
      onEditProfile?.();
    }
  }, [
    campusIdentityArgs,
    cancelSocialStationApproach,
    currentPlayerId,
    leaveWorld,
    onEditProfile,
    personalMode,
    stopNpcApproach,
    worldId,
  ]);

  const handleDeleteAccount = useCallback(async () => {
    if (deletingAccount || !window.confirm(t('gameShell.menu.deleteAccountConfirm'))) return;
    setDeletingAccount(true);
    stopNpcApproach();
    try {
      if (worldId && currentPlayerId && !personalMode) {
        await leaveWorld({ worldId, ...campusIdentityArgs }).catch(() => undefined);
      }
      const deletionJobId = await prepareAccountDeletion({});
      try {
        await onDeleteAccount?.();
      } catch (error) {
        await cancelPreparedAccountDeletion({ jobId: deletionJobId }).catch(() => undefined);
        throw error;
      }
      clearLocalCampusHandoffState();
      if (currentProfile) {
        clearGoldieDraft(currentProfile._id);
        clearFeedbackAccountDrafts(currentProfile._id);
        try {
          const account = currentProfile._id;
          for (const key of Object.keys(localStorage)) {
            if (
              key === `ttown:signal-card:v3:${account}` ||
              key.startsWith(`ttown:student-chat:v3:${account}:`)
            )
              localStorage.removeItem(key);
          }
        } catch {
          /* Storage may be unavailable. */
        }
      }
      await Promise.resolve(onSignOut?.()).catch(() => undefined);
    } catch (error) {
      showToast(
        safeErrorMessage(error, t('gameShell.menu.deleteAccountFailed'), 'account-deletion'),
      );
      setDeletingAccount(false);
    }
  }, [
    campusIdentityArgs,
    currentPlayerId,
    currentProfile,
    cancelPreparedAccountDeletion,
    deletingAccount,
    leaveWorld,
    onDeleteAccount,
    onSignOut,
    prepareAccountDeletion,
    personalMode,
    safeErrorMessage,
    showToast,
    stopNpcApproach,
    t,
    worldId,
  ]);

  const handleEntryRetry = useCallback(async () => {
    if (!joinInput) {
      joinAttemptRef.current = null;
      setEntryError('');
      setEntryPhase('loading');
      setEntryAttempt((attempt) => attempt + 1);
      return;
    }

    setEntryPhase('joining');
    setEntryError('');
    try {
      const outcome = await queryInputOutcome(convex, joinInput.inputId, campusIdentityArgs);
      if (outcome.status === 'pending') {
        setEntryPhase('delayed');
        setEntryError(t('gameShell.entry.delayed'));
      }
    } catch (error) {
      logDevelopmentError('world-entry-retry', error);
      const classifiedError = classifyWorldEntryError(error, {
        fallback: t('gameShell.toasts.enterCampusFailed'),
        language: i18n.resolvedLanguage,
      });
      if (classifiedError.kind === 'maintenance') {
        setEntryPhase('maintenance');
        setEntryError('');
        return;
      }
      if (classifiedError.kind === 'capacity') {
        setPresenceMode('observer');
        setEntryPhase('ready');
        setEntryError('');
        return;
      }
      joinAttemptRef.current = null;
      setJoinInput(null);
      setEntryPhase('failed');
      setEntryError(
        classifiedError.kind === 'timeout' ? t('gameShell.entry.timeout') : classifiedError.message,
      );
    }
  }, [campusIdentityArgs, convex, i18n.resolvedLanguage, joinInput, t]);

  const mapReady =
    entryPhase === 'ready' &&
    Boolean(worldId && engineId && game &&
      (currentPlayerId || presenceMode === 'observer' || !hasRecentWorldActivity));
  useEffect(() => {
    if (!introCompanionOnboarding || !petAdventureEnabled || !petHome?.enabled || !currentProfile)
      return;
    if (petHome.pet?.adoptionStatus === 'named') {
      return;
    }
    if (
      !mapReady ||
      introCompanionOpened.current ||
      entryHandoff?.accessMode !== 'full' ||
      universityId !== 'thu_town'
    )
      return;
    introCompanionOpened.current = true;
    setPetHomeRequest((value) => value + 1);
    setModal('pet');
  }, [
    introCompanionOnboarding,
    petAdventureEnabled,
    petHome,
    currentProfile,
    mapReady,
    entryHandoff?.accessMode,
    universityId,
  ]);
  const goldieAvailable = Boolean(
    mapReady && currentProfile && isUniversityOpenForEntry(universityId),
  );
  const goldieEligible = Boolean(
    goldieAvailable &&
      currentPlayerId &&
      presenceMode !== 'observer' &&
      !(
        introCompanionOnboarding &&
        petAdventureEnabled &&
        petHome?.enabled &&
        petHome.pet?.adoptionStatus !== 'named'
      ),
  );
  const goldiePosition = useMemo(
    () => (game ? getGoldiePosition(game.worldMap, universityId) : undefined),
    [game?.worldMap, universityId],
  );
  const beginGoldieApproach = () => {
    const player = currentPlayerId ? game?.world.players.get(currentPlayerId) : undefined;
    if (!player || !game || !goldiePosition || !goldieEligible) return;
    stopNpcApproach();
    cancelSocialStationApproach();
    setModal(null);
    goldieApiRef.current?.setSheet(null);
    const generation = ++goldieApproachGeneration.current;
    const destination = getNpcApproachDestination({
      npcPosition: goldiePosition,
      playerPosition: player.position,
      isWorldBlocked: (point) => blockedWithPositions(point, [], game.worldMap) !== null,
      occupiedPositions: [...game.world.players.values()]
        .filter((p) => p.id !== currentPlayerId)
        .map((p) => p.position),
    });
    if (!destination) {
      showToast(
        i18n.resolvedLanguage?.startsWith('en')
          ? 'The path is blocked. Try another clear spot nearby.'
          : '这条路暂时走不通，请换个空地再试。',
      );
      return;
    }
    setGoldieApproach({ kind: 'approaching', destination, movePending: true });
    void sendMoveTo(destination, undefined, true, 'goldie')
      .then((result) => {
        if (goldieApproachGeneration.current !== generation) return;
        if (result.outcome.status === 'pending' || !result.outcome.value.movementRequestId)
          throw new Error('Movement pending');
        setGoldieApproach({
          kind: 'approaching',
          destination: result.outcome.value.resolvedDestination ?? destination,
          movePending: false,
          movementRequestId: result.outcome.value.movementRequestId,
        });
      })
      .catch(() => {
        if (goldieApproachGeneration.current !== generation) return;
        setGoldieApproach({ kind: 'idle' });
        showToast(
          i18n.resolvedLanguage?.startsWith('en')
            ? 'Could not reach Goldie. Please try again.'
            : '暂时没能走到小金身边，请再试一次。',
        );
      });
  };
  const goldie = useGoldieController({
    accountKey: currentProfile?._id ?? '',
    universityId,
    campusIdentityArgs,
    available: goldieAvailable,
    canStart: goldieEligible,
    worldId,
    position: currentPlayer?.position,
    moving: Boolean(currentPlayer?.pathfinding),
    automaticWelcomeBlocked: petMetroApproaching,
    near: Boolean(
      currentPlayer &&
        goldiePosition &&
        distanceBetweenPositions(currentPlayer.position, goldiePosition) <= CONVERSATION_DISTANCE,
    ),
    surface: modal,
    navigate: (destination) => {
      goldieApiRef.current?.setSheet(null);
      if (destination === 'goldie') {
        beginGoldieApproach();
        return;
      }
      if (destination === 'pavilion') {
        cancelGoldieApproach();
        setModal(null);
        stopNpcApproach();
        cancelSocialStationApproach();
        setPetMetroApproaching(false);
        if (
          currentPlayer &&
          distanceBetweenPositions(currentPlayer.position, TOWN_TODAY_PAVILION.readingTile) < 0.45
        ) {
          if (currentPlayer.pathfinding) void sendMoveTo(null).catch(() => undefined);
          setModal('townDaily');
          return;
        }
        void sendMoveTo(TOWN_TODAY_PAVILION.readingTile, undefined, true).catch(() =>
          showToast('暂时无法到达小亭，请再试一次。'),
        );
        return;
      }
      if (destination === 'metro') {
        walkToPetMetro();
        return;
      }
      if (destination === 'card' || destination === 'forum') {
        setModal('socialSquare');
        setSignalTab(destination === 'card' ? 'mine' : 'forum');
        return;
      }
      if (destination === 'pet') setPetHomeRequest((value) => value + 1);
      setModal(destination as ModalName);
    },
    locate: async () => {
      if (!currentPlayerId || !game?.world.players.has(currentPlayerId)) return false;
      setSelectedElement({ kind: 'player', id: currentPlayerId });
      setGoldieLocateRequest((value) => value + 1);
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
      return true;
    },
    returnToGoldie: () => {
      setModal(null);
      setLocateGoldieRequest((value) => value + 1);
    },
    approachGoldie: beginGoldieApproach,
  });
  const companionWelcomePresented = useRef('');
  useEffect(() => {
    if (!goldie.loaded || !mapReady || !petHome?.enabled || petHome.pet?.adoptionStatus !== 'named')
      return;
    if (goldie.quests?.state.companionWelcomeSeenAt || goldie.quests?.state.graduatedAt) {
      if (introCompanionOnboarding) {
        clearIntroProgress();
        setIntroCompanionOnboarding(false);
      }
      return;
    }
    if (companionWelcomePresented.current === currentProfile?._id) return;
    if (goldie.sheet || (modal && modal !== 'pet')) return;
    companionWelcomePresented.current = currentProfile?._id ?? '';
    setPetHomeRequest((value) => value + 1);
    setModal('pet');
  }, [
    goldie.loaded,
    goldie.quests?.state.companionWelcomeSeenAt,
    goldie.quests?.state.graduatedAt,
    mapReady,
    petHome?.enabled && petHome.pet?.adoptionStatus,
    currentProfile?._id,
    modal,
    goldie.sheet,
    introCompanionOnboarding,
  ]);
  goldieApiRef.current = goldie;
  const lastGoldieOpenRequest = useRef(goldieOpenRequest);
  useEffect(() => {
    if (lastGoldieOpenRequest.current === goldieOpenRequest) return;
    lastGoldieOpenRequest.current = goldieOpenRequest;
    goldie.open();
  }, [goldieOpenRequest, goldie.open]);
  useEffect(() => {
    const player = currentPlayerId ? game?.world.players.get(currentPlayerId) : undefined;
    if (!player) return;
    const before = manualGoldieMove.current;
    if (
      before &&
      player.lastMovementRequestId !== before.requestId &&
      !player.pathfinding &&
      Math.hypot(player.position.x - before.x, player.position.y - before.y) > 0.25
    ) {
      manualGoldieMove.current = null;
      goldie.emit({ type: 'moved' });
    }
    const nearGoldie = Boolean(
      goldiePosition &&
        distanceBetweenPositions(player.position, goldiePosition) <= CONVERSATION_DISTANCE,
    );
    goldie.report('graduate', nearGoldie);
    if (goldieApproach.kind !== 'approaching' || goldieApproach.movePending || !goldiePosition)
      return;
    if (!hasObservedNpcMoveCommand(player.lastMovementRequestId, goldieApproach.movementRequestId))
      return;
    if (nearGoldie && !player.pathfinding) {
      setGoldieApproach({ kind: 'idle' });
      goldie.emit({ type: 'goldie_arrived' });
    } else if (!player.pathfinding) {
      setGoldieApproach({ kind: 'idle' });
      showToast(
        i18n.resolvedLanguage?.startsWith('en')
          ? 'Try moving closer to Goldie.'
          : '请再往小金身边走近一点。',
      );
    }
  }, [
    currentPlayerId,
    game,
    goldiePosition,
    goldieApproach,
    goldie.emit,
    goldie.report,
    goldie.active,
    i18n.resolvedLanguage,
    showToast,
  ]);
  const openGoldie = () => {
    stopNpcApproach();
    cancelSocialStationApproach();
    setModal(null);
    setGoldieOpenRequest((value) => value + 1);
  };
  useEffect(() => {
    if (modal === 'help' && goldieAvailable) {
      setModal(null);
      setGoldieOpenRequest((value) => value + 1);
    }
  }, [modal, goldieAvailable]);
  const openSponsorBoard = (campaignId?: string) => {
    setSelectedSponsorId(campaignId);
    stopNpcApproach();
    setSelectedElement(undefined);
    setModal('sponsors');
  };
  const openTownToday = useCallback(() => {
    if (!currentProfile || universityId !== 'thu_town' || modal || goldie.sheet) return;
    stopNpcApproach();
    cancelSocialStationApproach();
    setPetMetroApproaching(false);
    setSelectedElement(undefined);
    void sendMoveTo(null).catch(() => undefined);
    setModal('townDaily');
  }, [
    currentProfile,
    universityId,
    modal,
    goldie.sheet,
    stopNpcApproach,
    cancelSocialStationApproach,
    sendMoveTo,
  ]);
  const pavilionVisit = useRef<{ key: string; visit?: PavilionVisit }>({ key: '' });
  const pavilionPlayerX = currentPlayer?.position.x;
  const pavilionPlayerY = currentPlayer?.position.y;
  useEffect(() => {
    const key = `${worldId}:${currentProfile?._id}:${currentPlayerId}`;
    if (pavilionVisit.current.key !== key) pavilionVisit.current = { key };
    if (
      pavilionPlayerX === undefined ||
      pavilionPlayerY === undefined ||
      universityId !== 'thu_town' ||
      !currentPlayer?.human
    ) {
      pavilionVisit.current.visit = undefined;
      return;
    }
    const result = advancePavilionVisit(
      pavilionVisit.current.visit,
      { x: pavilionPlayerX, y: pavilionPlayerY },
      Boolean(currentProfile && !modal && !goldie.sheet),
    );
    pavilionVisit.current.visit = result.visit;
    if (result.open) openTownToday();
  }, [
    worldId,
    currentProfile,
    currentPlayerId,
    pavilionPlayerX,
    pavilionPlayerY,
    currentPlayer?.human,
    universityId,
    modal,
    goldie.sheet,
    openTownToday,
  ]);
  const walkToPetMetro = () => {
    const destination = PET_METRO_APPROACH_CELLS[1];
    cancelGoldieApproach();
    stopNpcApproach();
    cancelSocialStationApproach();
    goldieApiRef.current?.setSheet(null);
    setModal(null);
    setPetMetroApproaching(true);
    void sendMoveTo(destination, undefined, true)
      .then(() => {
        showToast(
          i18n.resolvedLanguage?.startsWith('en')
            ? 'Walking to the THU metro entrance…'
            : '正在前往清华地铁站…',
        );
      })
      .catch(() => {
        setPetMetroApproaching(false);
        showToast(
          i18n.resolvedLanguage?.startsWith('en')
            ? 'The route to the metro is blocked. Try moving nearby first.'
            : '前往地铁站的路线暂时受阻，请先移动到附近再试。',
        );
      });
  };
  useEffect(() => {
    if (petMetroApproaching && nearPetMetro) {
      setPetMetroApproaching(false);
      setPetPreparationRequest((value) => value + 1);
      setModal('pet');
    }
  }, [petMetroApproaching, nearPetMetro]);
  const mapContext: GameShellMapContext = {
    worldId,
    engineId,
    game: mapReady ? game : undefined,
    historicalTime,
    worldRunning: worldState?.engine?.running === true,
    goldieMarker: goldie.quests?.marker,
    goldieBusy: goldieApproach.kind === 'approaching' || goldie.sheet !== null || goldie.busy,
    width: width ?? 0,
    height: height ?? 0,
    inputBlocked: Boolean(modal) || Boolean(goldie.sheet),
    selectedElement,
    setSelectedElement: selectMapElement,
    currentPlayerId,
    cameraFollowRequest,
    followPlayerId:
      interaction.kind === 'approaching' ||
      petMetroApproaching ||
      socialStationApproach.kind === 'approaching' ||
      goldieApproach.kind === 'approaching'
        ? currentPlayerId
        : undefined,
    onManualMove: () => {
      setPetMetroApproaching(false);
      cancelApproachForManualMove();
    },
    campusIdentityArgs,
    universityId,
    sponsorBoardEnabled,
    sponsorRotation,
    onOpenSponsorBoard: openSponsorBoard,
    atmosphereEnabled: atmosphere.enabled,
    atmospherePhase: atmosphere.phase,
    atmosphereVisual: atmosphere.visual,
    streetlightIntensity: atmosphere.streetlightIntensity,
    socialStationState,
    onSocialStationClick: beginSocialStationApproach,
    onOpenTownToday: currentProfile && universityId === 'thu_town' ? openTownToday : undefined,
    onOpenGoldie: goldieAvailable ? beginGoldieApproach : undefined,
    locateRequest: goldieLocateRequest,
    locateGoldieRequest,
    petCompanion:
      petAdventureEnabled &&
      petHome?.enabled &&
      petHome.pet?.adoptionStatus === 'named' &&
      !petHome.activeTrip
        ? { species: petHome.pet.species, name: petHome.pet.name, greeting: petGreeting }
        : departingCompanion
          ? { ...departingCompanion, departing: true }
          : undefined,
    onPetClick: petHome?.enabled ? () => setModal('pet') : undefined,
    onPetDepartureComplete: () => setDepartingCompanion(undefined),
    onPetMetroClick: petHome?.enabled
      ? () => {
          if (nearPetMetro) {
            setPetPreparationRequest((value) => value + 1);
            setModal('pet');
          } else walkToPetMetro();
        }
      : undefined,
  };
  const mapNode = mapRenderer ? (
    mapRenderer(mapContext)
  ) : (
    <MapViewportSlot context={mapContext} convex={convex} />
  );

  return (
    <GoldieContext.Provider value={goldie}>
      <GameConnectionNotice />
      <section
        data-goldie-status={!goldie.loaded ? 'loading' : (goldie.state?.status ?? 'new')}
        className="webgame-shell webgame-shell-v11 webgame-viewport overflow-hidden bg-[#24140d] text-[#24140d]"
        style={{ fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace' }}
      >
        <div
          className="webgame-viewport-frame relative h-full overflow-hidden border-[6px] border-[#24140d] bg-[#ecd09b]"
          ref={gameWrapperRef}
        >
          <Hud
            townName={townName}
            campusTime={atmosphere.clock.label}
            atmospherePhase={atmosphere.phase}
            t={t}
            openMenu={() => setModal('menu')}
          />
          {mapReady ? (
            mapNode
          ) : (
            <WorldEntryStatus
              phase={entryPhase}
              error={entryError}
              onRetry={() => void handleEntryRetry()}
            />
          )}
          {mapReady && (
            <>
              {petAdventureEnabled && petHome?.enabled && nearPetMetro && !modal && (
                <aside
                  className="pet-station-card"
                  aria-label={i18n.language.startsWith('zh') ? '地铁站' : 'Metro station'}
                >
                  <img src="/ai-town/assets/pet-adventure/ui/train.png" alt="" />
                  <div>
                    <strong>{i18n.language.startsWith('zh') ? '五道口' : 'Wudaokou'}</strong>
                    <small>
                      {petHome.timing?.timingProfile === 'local-5m' ? '5 min · test' : '8 h'} ·
                      20:00–24:00
                    </small>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setPetPreparationRequest((value) => value + 1);
                      setModal('pet');
                    }}
                  >
                    {i18n.language.startsWith('zh') ? '准备出发' : 'Prepare trip'}
                  </button>
                </aside>
              )}
              {presenceMode === 'observer' && (
                <ObserverNotice
                  onTryPlayerSlot={() => {
                    setPresenceMode('player');
                    setEntryPhase('loading');
                    setEntryAttempt((attempt) => attempt + 1);
                  }}
                />
              )}
              <GoldieGuide
                identity={campusIdentityArgs}
                petEnabled={petAdventureEnabled && petHome?.enabled === true}
              />
              <BottomDock
                t={t}
                setModal={(next) => {
                  if (next === 'pet' && modal === 'pet') setPetHomeRequest((value) => value + 1);
                  setModal(next);
                }}
                activeModal={modal}
                hasNew={hasNewBulletin}
                petEnabled={petAdventureEnabled && petHome?.enabled === true}
                forumUnread={forumUnread}
                signalUnread={socialStationState?.responseActivityCount ?? 0}
                studentUnread={socialStationState?.unreadMessageCount ?? 0}
              />
              <NpcInteractionNotice
                interaction={interaction}
                onCancel={() => stopNpcApproach()}
                onRetry={retryNpcApproach}
              />
              <SocialStationApproachNotice
                state={socialStationApproach}
                onCancel={cancelSocialStationApproach}
                onRetry={beginSocialStationApproach}
              />
              <SocialStationApproachNotice
                target="goldie"
                state={goldieApproach}
                onCancel={() => {
                  goldieApproachGeneration.current += 1;
                  setGoldieApproach({ kind: 'idle' });
                  void sendMoveTo(null).catch(() => undefined);
                }}
                onRetry={beginGoldieApproach}
              />
            </>
          )}

          <PanelErrorBoundary
            modal={modal}
            onClose={() => {
              if (modal === 'contacts') stopNpcApproach();
              setModal(null);
            }}
          >
            {mapReady && modal === 'contacts' && worldId && (
              <ContactsPanel
                key={currentProfile?._id}
                studentThreadId={studentContact?.threadId}
                studentDraft={studentContact?.draft}
                onDiscover={() => setModal('socialSquare')}
                worldId={worldId}
                universityId={universityId}
                currentProfile={currentProfile}
                campusIdentityArgs={campusIdentityArgs}
                npcViews={npcViews}
                npcRosterStatus={npcRoster.status}
                interaction={interaction}
                selectedContactRole={selectedContactRole}
                setSelectedContactRole={setSelectedContactRole}
                observedConversationId={observedConversationId}
                onStopObserving={() => setObservedConversationId(undefined)}
                onApproachNpc={(npc) => beginNpcApproach(npc, true)}
                onCancelApproach={() => stopNpcApproach()}
                onOpenGoldie={openGoldie}
                onClose={() => {
                  setObservedConversationId(undefined);
                  stopNpcApproach();
                  setModal(null);
                }}
                onConversationEnded={() => stopNpcApproach()}
              />
            )}
            {modal === 'townDaily' && currentProfile && (
              <TownDailyPanel
                key={currentProfile._id}
                identity={campusIdentityArgs}
                onClose={() => setModal(null)}
              />
            )}
            {modal === 'socialSquare' && currentProfile !== undefined && (
              <SocialSquarePanel
                key={currentProfile?._id}
                onOpenStudentChat={(threadId, draft) => {
                  stopNpcApproach();
                  setObservedConversationId(undefined);
                  setStudentContact({ threadId, draft });
                  setModal('contacts');
                }}
                activeTab={signalTab}
                onTabChange={setSignalTab}
                forumUnread={forumUnread}
                accountKey={currentProfile?._id ?? ''}
                profile={
                  currentProfile
                    ? {
                        ...currentProfile,
                      }
                    : undefined
                }
                campusIdentityArgs={campusIdentityArgs}
                onClose={() => setModal(null)}
              />
            )}
            {modal === 'contacts' && !mapReady && (
              <LoadingModal title={t('gameShell.contacts.title')} onClose={() => setModal(null)} />
            )}
            {modal === 'socialSquare' && currentProfile === undefined && (
              <LoadingModal
                title={t('gameShell.menu.socialSquare')}
                onClose={() => setModal(null)}
              />
            )}

            {mapReady && modal === 'bulletin' && (
              <BulletinPanel
                universityId={universityId}
                setModal={setModal}
                campusIdentityArgs={campusIdentityArgs}
              />
            )}
            {mapReady && modal === 'pet' && petAdventureEnabled && (
              <PetPanel
                fromEntryIntro={introCompanionOnboarding}
                welcomePending={Boolean(
                  goldie.loaded &&
                    !goldie.quests?.state.graduatedAt &&
                    !goldie.quests?.state.companionWelcomeSeenAt,
                )}
                onAcknowledgeWelcome={() =>
                  goldie.quests?.acknowledge('companion') ?? Promise.resolve(false)
                }
                onMeetGoldie={beginGoldieApproach}
                homeRequest={petHomeRequest}
                accountKey={currentProfile?._id}
                onClose={() => setModal(null)}
                campusIdentityArgs={campusIdentityArgs}
                worldId={worldId}
                nearMetro={nearPetMetro}
                playerPosition={currentPlayer?.position}
                preparationRequest={petPreparationRequest}
                onPreparationRequestConsumed={() => setPetPreparationRequest(0)}
                onWalkToMetro={walkToPetMetro}
              />
            )}
            {modal === 'sponsors' && sponsorBoardEnabled && (
              <SponsorPanel
                setModal={setModal}
                state={sponsorCampaignState}
                selectedCampaignId={selectedSponsorId}
                contact={boardContact}
                analytics={partnerAnalytics}
              />
            )}
            {modal === 'settings' && (
              <SettingsModal
                setModal={setModal}
                atmosphereEnabled={atmosphere.enabled}
                atmosphereMode={atmosphere.mode}
                setAtmosphereMode={atmosphere.setMode}
              />
            )}
            {modal === 'help' && <HelpModal setModal={setModal} />}
            {modal === 'menu' && (
              <GameMenuModal
                t={t}
                onQuests={() => {
                  setModal(null);
                  goldie.open();
                }}
                onFeedback={() => {
                  setModal(null);
                  goldie.setSheet('feedback');
                }}
                setModal={setModal}
                onEditProfile={() => {
                  void handleEditProfile();
                }}
                onSignOut={() => {
                  void handleSignOut();
                }}
                onDeleteAccount={() => {
                  void handleDeleteAccount();
                }}
                signingOut={signingOut}
                deletingAccount={deletingAccount}
              />
            )}
          </PanelErrorBoundary>
          <Toast message={toast} />
        </div>
      </section>
    </GoldieContext.Provider>
  );
}

function useCampusNpcRoster(
  game: ServerGame | undefined,
  universityId: string,
): Omit<CampusNpcRosterState, 'worldId'> {
  const descriptions = game?.playerDescriptions;
  // Membership changes matter to the contacts list; walking coordinates do not.
  const playerIds = game ? [...game.world.players.keys()].sort().join(',') : undefined;
  return useMemo(() => {
    if (playerIds === undefined || !descriptions) return { status: 'loading', views: [] };
    try {
      return {
        status: 'ready',
        views: buildCampusNpcViews({
          universityId,
          currentPlayerIds: new Set(playerIds.split(',')),
          playerDescriptions: [...descriptions.values()],
        }),
      };
    } catch (error) {
      logDevelopmentError('campus-npc-roster-data', error);
      return { status: 'error', views: [] };
    }
  }, [descriptions, playerIds, universityId]);
}

function getTownName(_campusTown: { town?: { shortName?: string } | null } | null | undefined) {
  return 'T-Town';
}

function Hud({
  townName,
  campusTime,
  atmospherePhase,
  t,
  openMenu,
}: {
  townName: string;
  campusTime: string;
  atmospherePhase: AtmospherePhase;
  t: ReturnType<typeof useTranslation>['t'];
  openMenu: () => void;
}) {
  return (
    <header className="webgame-hud absolute left-0 right-0 top-0 z-30 border-b-[5px] border-[#24140d] bg-[#7c4728] text-white shadow-[0_6px_0_rgba(36,20,13,.22)]">
      <div className="webgame-hud-row grid h-full grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-2">
        <div className="webgame-town-name flex min-w-0 items-center">
          <BrandMark townName={townName} />
        </div>
        <div className="webgame-hud-status flex min-w-0 items-center justify-center gap-3">
          <div className="inline-flex min-w-0 items-center gap-2 text-xs font-black">
            <span data-atmosphere-icon={getAtmosphereIcon(atmospherePhase)} aria-hidden="true">
              <Icon
                name={getAtmosphereIcon(atmospherePhase)}
                className="h-4 w-4 shrink-0 text-[#dca82a]"
              />
            </span>
            <span className="shrink-0 tabular-nums">{campusTime}</span>
          </div>
        </div>
        <button
          onClick={openMenu}
          aria-label={t('gameShell.hud.openMenu')}
          title={t('gameShell.hud.openMenu')}
          type="button"
          data-testid="webgame-menu-button"
          className="grid min-h-[44px] min-w-[44px] shrink-0 place-items-center border-[4px] border-[#24140d] bg-[#fff9dc] text-[#24140d] shadow-[inset_2px_2px_0_white,inset_-2px_-2px_0_#d7aa6c] outline-none focus-visible:ring-4 focus-visible:ring-[#fff0bd] active:translate-x-0.5 active:translate-y-0.5"
        >
          <Icon name="menu" className="h-5 w-5" />
        </button>
      </div>
    </header>
  );
}

function WorldEntryStatus({
  phase,
  error,
  onRetry,
}: {
  phase: WorldEntryPhase;
  error: string;
  onRetry: () => void;
}) {
  const { t } = useTranslation();
  const isMaintenance = phase === 'maintenance';
  const isFailed = phase === 'failed';
  const isDelayed = phase === 'delayed';
  const message = isMaintenance
    ? t('gameShell.entry.maintenanceBody')
    : isFailed
      ? error || t('gameShell.entry.failedBody')
      : isDelayed
        ? error || t('gameShell.entry.delayed')
        : phase === 'waking'
          ? t('gameShell.entry.wakingBody')
          : phase === 'joining'
            ? error || t('gameShell.entry.joiningBody')
            : t('gameShell.entry.loadingBody');

  return (
    <main className="absolute inset-0 grid place-items-center bg-[#6fa45a] px-4 pb-20 pt-24">
      <div
        className="grid w-full max-w-lg gap-3 border-[5px] border-[#24140d] bg-[#fff9dc] p-5 text-center text-sm font-black shadow-[8px_8px_0_rgba(36,20,13,.28)]"
        role={isFailed ? 'alert' : 'status'}
        aria-live="polite"
      >
        <h1 className="m-0 text-2xl">
          {isMaintenance
            ? t('gameShell.entry.maintenanceTitle')
            : isFailed
              ? t('gameShell.entry.failedTitle')
              : t('gameShell.entry.connectingTitle')}
        </h1>
        <p className="m-0 leading-relaxed text-[#65412a]">{message}</p>
        {(isFailed || isDelayed) && (
          <PixelButton tone="green" onClick={onRetry} testId="webgame-entry-retry">
            {isDelayed ? t('gameShell.entry.checkProgress') : t('gameShell.entry.retry')}
          </PixelButton>
        )}
      </div>
    </main>
  );
}

function ObserverNotice({ onTryPlayerSlot }: { onTryPlayerSlot: () => void }) {
  const { t } = useTranslation();
  return (
    <aside
      className="absolute right-3 top-[76px] z-30 flex max-w-[min(26rem,calc(100%-1.5rem))] items-center gap-2 border-[4px] border-[#24140d] bg-[#fff0bd] p-2 text-xs font-black shadow-[4px_4px_0_rgba(36,20,13,.25)]"
      role="status"
      data-testid="webgame-observer-notice"
    >
      <span className="min-w-0 flex-1">{t('gameShell.entry.observerBody')}</span>
      <PixelButton tone="green" onClick={onTryPlayerSlot}>
        {t('gameShell.entry.tryPlayerSlot')}
      </PixelButton>
    </aside>
  );
}

function NpcInteractionNotice({
  interaction,
  onCancel,
  onRetry,
}: {
  interaction: NpcInteractionState;
  onCancel: () => void;
  onRetry: (failure: Extract<NpcInteractionState, { kind: 'failed' }>) => void;
}) {
  const { t } = useTranslation();
  if (interaction.kind === 'idle') return null;

  const isFailed = interaction.kind === 'failed';
  return (
    <aside
      className="webgame-npc-interaction absolute left-1/2 z-30 flex w-[min(92vw,520px)] -translate-x-1/2 items-center gap-3 border-[5px] border-[#24140d] bg-[#fff9dc] p-3 text-xs font-black shadow-[7px_7px_0_rgba(36,20,13,.26)]"
      role={isFailed ? 'alert' : 'status'}
      aria-live="polite"
      data-testid="webgame-npc-interaction"
    >
      <NpcPortrait
        universityId={interaction.npc.universityId}
        role={interaction.npc.role}
        characterKey={interaction.npc.character}
        name={interaction.npc.name}
        className="border-[3px] border-[#24140d] bg-[#f1d49d]"
      />
      <div className="min-w-0 flex-1">
        <b className="block truncate text-sm">{interaction.npc.name}</b>
        <p className={`m-0 mt-1 ${isFailed ? 'text-[#8b1e1e]' : 'text-[#65412a]'}`}>
          {isFailed
            ? interaction.message
            : interaction.movePending
              ? t('gameShell.contacts.routePreparing')
              : t('gameShell.contacts.walkingTo', { name: interaction.npc.name })}
        </p>
      </div>
      <div className="flex shrink-0 flex-wrap justify-end gap-2">
        {isFailed && (
          <PixelButton tone="green" onClick={() => onRetry(interaction)}>
            {t('gameShell.contacts.retryApproach')}
          </PixelButton>
        )}
        <PixelButton tone="paper" onClick={onCancel}>
          {t('gameShell.contacts.cancelApproach')}
        </PixelButton>
      </div>
    </aside>
  );
}

function MapViewportSlot({
  context,
  convex,
}: {
  context: GameShellMapContext;
  convex: ReturnType<typeof useConvex>;
}) {
  const { t } = useTranslation();
  const {
    worldId,
    engineId,
    game,
    inputBlocked,
    historicalTime,
    worldRunning,
    goldieBusy,
    goldieMarker,
    setSelectedElement,
    currentPlayerId,
    cameraFollowRequest,
    followPlayerId,
    onManualMove,
    campusIdentityArgs,
    universityId,
    sponsorBoardEnabled,
    sponsorRotation,
    onOpenSponsorBoard,
    atmosphereEnabled,
    atmospherePhase,
    atmosphereVisual,
    streetlightIntensity,
    socialStationState,
    onSocialStationClick,
    onOpenTownToday,
    onOpenGoldie,
    locateRequest,
    locateGoldieRequest,
    petCompanion,
    onPetClick,
    onPetMetroClick,
    onPetDepartureComplete,
  } = context;

  const nightArtworkUrl = atmosphereEnabled
    ? getCampusNightArtwork(universityId, game?.worldMap)
    : undefined;
  const [playfieldRef, playfield] = useElementSize();

  return (
    <main
      ref={playfieldRef}
      className="webgame-map-slot absolute inset-0 overflow-hidden bg-[#77aa55]"
      data-testid="webgame-map-slot"
      data-atmosphere-enabled={atmosphereEnabled ? 'true' : undefined}
      data-atmosphere-phase={atmosphereEnabled ? atmospherePhase : undefined}
      data-streetlight-intensity={streetlightIntensity ?? 0}
      data-night-artwork={nightArtworkUrl ? 'true' : undefined}
    >
      {!worldId || !engineId || !game || playfield.width <= 0 || playfield.height <= 0 ? (
        <div className="grid h-full place-items-center bg-[#6fa45a]">
          <div className="border-[5px] border-[#24140d] bg-[#fff9dc] p-4 text-center text-sm font-black shadow-[6px_6px_0_rgba(36,20,13,.22)]">
            {t('gameShell.map.loading')}
          </div>
        </div>
      ) : (
        <>
          <div
            className="webgame-map-canvas h-full w-full"
            style={{
              imageRendering: 'auto',
              ...(atmosphereEnabled && atmosphereVisual && !nightArtworkUrl
                ? {
                    filter: `brightness(${atmosphereVisual.brightness}) saturate(${atmosphereVisual.saturation}) contrast(${atmosphereVisual.contrast})`,
                  }
                : {}),
            }}
          >
            <Stage
              width={playfield.width}
              height={playfield.height}
              options={{
                backgroundColor: 0x7ab5ff,
                antialias: true,
                autoDensity: true,
                resolution: Math.min(window.devicePixelRatio || 1, 2),
              }}
            >
              <ConvexProvider client={convex}>
                <PixiGame
                  game={game}
                  inputBlocked={inputBlocked}
                  worldId={worldId}
                  engineId={engineId}
                  width={playfield.width}
                  height={playfield.height}
                  historicalTime={historicalTime}
                  worldRunning={worldRunning}
                  goldieBusy={goldieBusy}
                  goldieMarker={goldieMarker}
                  setSelectedElement={setSelectedElement}
                  currentPlayerId={currentPlayerId}
                  cameraFollowRequest={cameraFollowRequest}
                  followPlayerId={followPlayerId}
                  onManualMove={onManualMove}
                  campusIdentityArgs={campusIdentityArgs}
                  universityId={universityId}
                  streetlightIntensity={streetlightIntensity}
                  nightArtworkUrl={nightArtworkUrl}
                  sponsorBoardEnabled={sponsorBoardEnabled}
                  sponsorRotation={sponsorRotation}
                  onOpenSponsorBoard={onOpenSponsorBoard}
                  socialStationState={socialStationState}
                  onSocialStationClick={onSocialStationClick}
                  onOpenTownToday={onOpenTownToday}
                  onOpenGoldie={onOpenGoldie}
                  locateRequest={locateRequest}
                  locateGoldieRequest={locateGoldieRequest}
                  petCompanion={petCompanion}
                  onPetClick={onPetClick}
                  onPetMetroClick={onPetMetroClick}
                  onPetDepartureComplete={onPetDepartureComplete}
                />
              </ConvexProvider>
            </Stage>
          </div>
          {atmosphereEnabled && atmosphereVisual && !nightArtworkUrl && (
            <div
              className="pointer-events-none absolute inset-0 z-10"
              style={{ backgroundColor: atmosphereVisual.overlay }}
              aria-hidden="true"
            />
          )}
        </>
      )}
    </main>
  );
}

function SocialStationApproachNotice({
  state,
  onCancel,
  onRetry,
  target = 'social',
}: {
  state: SocialStationApproachState;
  onCancel: () => void;
  onRetry: () => void;
  target?: 'social' | 'goldie';
}) {
  const { t, i18n } = useTranslation();
  if (state.kind === 'idle') return null;
  const failed = state.kind === 'failed';
  const goldie = target === 'goldie';
  const english = i18n.resolvedLanguage?.startsWith('en');
  return (
    <aside
      data-testid={goldie ? 'webgame-goldie-approach' : 'webgame-social-station-approach'}
      role={failed ? 'alert' : 'status'}
      aria-live="polite"
      className="absolute bottom-[94px] left-1/2 z-30 flex w-[min(92vw,520px)] -translate-x-1/2 items-center gap-3 border-[5px] border-[#24140d] bg-[#fff9dc] p-3 text-xs font-black shadow-[7px_7px_0_rgba(36,20,13,.26)]"
    >
      {goldie ? (
        <GoldiePortrait />
      ) : (
        <img
          src={socialAssetPath('signal-station/station-base.png')}
          alt=""
          className="h-20 w-[54px] shrink-0 object-contain [image-rendering:pixelated]"
        />
      )}
      <div className="min-w-0 flex-1">
        <b className="block text-sm">
          {goldie ? (english ? 'Goldie' : '小金') : t('gameShell.socialSquare.beaconTitle')}
        </b>
        <p className={`m-0 mt-1 ${failed ? 'text-[#8b1e1e]' : 'text-[#65412a]'}`}>
          {failed
            ? state.message
            : goldie
              ? english
                ? 'Walking to Goldie. Your quest journal will open when you arrive.'
                : '正在走向小金，到达后会打开任务簿。'
              : t('gameShell.socialSquare.walking')}
        </p>
      </div>
      <div className="flex shrink-0 flex-wrap justify-end gap-2">
        {failed && (
          <PixelButton tone="green" onClick={onRetry}>
            {t('gameShell.contacts.retryApproach')}
          </PixelButton>
        )}
        <PixelButton tone="paper" onClick={onCancel}>
          {t('gameShell.contacts.cancelApproach')}
        </PixelButton>
      </div>
    </aside>
  );
}

export function BottomDock({
  petEnabled = false,
  signalUnread = 0,
  studentUnread = 0,
  forumUnread = 0,
  t,
  setModal,
  activeModal,
  hasNew,
}: {
  t: ReturnType<typeof useTranslation>['t'];
  setModal: (modal: ModalName) => void;
  activeModal: ModalName;
  hasNew: boolean;
  petEnabled?: boolean;
  forumUnread?: number;
  signalUnread?: number;
  studentUnread?: number;
}) {
  const dockRef = useDockHeight();
  const actions: Array<{
    icon: IconName;
    label: string;
    modal: Exclude<ModalName, null>;
    tone: Tone;
    testId: string;
  }> = [
    {
      icon: 'chat',
      label: t('gameShell.dock.contacts'),
      modal: 'contacts',
      tone: 'blue',
      testId: 'webgame-dock-contacts',
    },
    {
      icon: 'signal',
      label: t('gameShell.dock.socialSquare'),
      modal: 'socialSquare',
      tone: 'purple',
      testId: 'webgame-dock-social-square',
    },
    {
      icon: 'newspaper',
      label: t('gameShell.dock.townDaily'),
      modal: 'townDaily',
      tone: 'burgundy',
      testId: 'webgame-dock-town-daily',
    },
  ];

  if (petEnabled)
    actions.push({
      icon: 'pet',
      label: t('gameShell.dock.pet'),
      modal: 'pet',
      tone: 'green',
      testId: 'webgame-dock-pet',
    });

  return (
    <footer
      ref={dockRef}
      className="webgame-bottom-dock absolute bottom-0 left-0 right-0 z-30 border-t-[5px] border-[#24140d] bg-[#7c4728] shadow-[0_-6px_0_rgba(36,20,13,.22)]"
    >
      <div
        className="webgame-dock-grid mx-auto grid h-full max-w-[960px] items-stretch gap-1"
        style={{ gridTemplateColumns: `repeat(${actions.length}, minmax(0, 1fr))` }}
      >
        {actions.map((action) => (
          <button
            key={action.modal}
            onClick={() => setModal(action.modal)}
            type="button"
            data-testid={action.testId}
            aria-pressed={activeModal === action.modal}
            className={`webgame-dock-button relative grid min-h-[44px] min-w-0 place-items-center gap-1 border-[3px] border-[#24140d] bg-[#fff9dc] px-1 py-1 text-[10px] font-black leading-tight text-[#24140d] shadow-[inset_2px_2px_0_white,inset_-2px_-2px_0_#d7aa6c] outline-none focus-visible:z-10 focus-visible:ring-4 focus-visible:ring-[#fff0bd] active:translate-x-0.5 active:translate-y-0.5 ${
              activeModal === action.modal ? 'bg-[#fff0bd] ring-4 ring-[#fff0bd]' : ''
            }`}
          >
            <Badge icon={action.icon} tone={action.tone} size="sm" />
            <span className="webgame-dock-label max-w-full">{action.label}</span>
            {((action.modal === 'socialSquare' && signalUnread + forumUnread > 0) ||
              (action.modal === 'contacts' && studentUnread > 0)) && (
              <span
                className="forum-dock-badge"
                aria-label={`${action.label}: ${action.modal === 'contacts' ? studentUnread : signalUnread + forumUnread}`}
              >
                {(action.modal === 'contacts' ? studentUnread : signalUnread + forumUnread) > 99
                  ? '99+'
                  : action.modal === 'contacts'
                    ? studentUnread
                    : signalUnread + forumUnread}
              </span>
            )}
            {action.modal === 'bulletin' && hasNew && (
              <span className="webgame-dock-new-badge absolute right-0 -top-2 border-[3px] border-[#24140d] bg-[#a34036] px-1 text-[9px] font-black text-white">
                {t('gameShell.dock.new')}
              </span>
            )}
          </button>
        ))}
      </div>
    </footer>
  );
}

function SettingsModal({
  setModal,
  atmosphereEnabled,
  atmosphereMode,
  setAtmosphereMode,
}: {
  setModal: (modal: ModalName) => void;
  atmosphereEnabled: boolean;
  atmosphereMode: AtmosphereMode;
  setAtmosphereMode: (mode: AtmosphereMode) => void;
}) {
  const { t, i18n } = useTranslation();

  const currentLanguage = normalizeGameShellLanguage(i18n.resolvedLanguage);

  return (
    <Modal
      title={t('gameShell.settings.title')}
      onClose={() => setModal(null)}
      testId="webgame-modal-settings"
    >
      <div className="grid gap-3 text-xs font-black">
        <div className="border-[3px] border-[#24140d] bg-[#fff9dc] p-3">
          <b className="block text-sm">{t('gameShell.settings.language')}</b>
          <div className="mt-2 inline-flex border-[3px] border-[#24140d] bg-[#fff9dc] p-1 text-[#24140d]">
            {(['zh', 'en'] as const).map((language) => (
              <button
                key={language}
                type="button"
                data-testid={`webgame-settings-language-${language}`}
                onClick={() => void i18n.changeLanguage(language)}
                aria-pressed={currentLanguage === language}
                className={`min-h-[44px] px-3 py-1 text-xs font-black outline-none focus-visible:ring-4 focus-visible:ring-[#dca82a] ${
                  currentLanguage === language ? 'bg-[#dca82a]' : 'bg-transparent'
                }`}
              >
                {language === 'en'
                  ? t('gameShell.settings.english')
                  : t('gameShell.settings.chinese')}
              </button>
            ))}
          </div>
        </div>
        {atmosphereEnabled && (
          <AtmosphereControls mode={atmosphereMode} onChange={setAtmosphereMode} />
        )}
      </div>
    </Modal>
  );
}

export function GameMenuModal({
  t,
  setModal,
  onEditProfile,
  onSignOut,
  onDeleteAccount,
  onFeedback,
  onQuests,
  signingOut,
  deletingAccount,
}: {
  t: ReturnType<typeof useTranslation>['t'];
  setModal: (modal: ModalName) => void;
  onEditProfile: () => void;
  onSignOut: () => void;
  onDeleteAccount: () => void;
  onFeedback?: () => void;
  onQuests?: () => void;
  signingOut: boolean;
  deletingAccount: boolean;
}) {
  return (
    <Modal
      title={t('gameShell.menu.title')}
      onClose={() => setModal(null)}
      testId="webgame-modal-menu"
    >
      <div className="grid gap-2 text-xs font-black">
        <MenuItem
          icon="status"
          label={t('gameShell.menu.editProfile')}
          badgeTone="blue"
          onClick={onEditProfile}
          testId="webgame-menu-edit-profile"
        />
        {onQuests && (
          <MenuItem
            icon="newspaper"
            label={t('gameShell.menu.quests')}
            onClick={onQuests}
            testId="webgame-menu-quests"
          />
        )}
        {onFeedback && (
          <MenuItem
            icon="chat"
            label={t('gameShell.menu.feedback')}
            onClick={onFeedback}
            testId="webgame-menu-feedback"
          />
        )}
        <MenuItem
          icon="settings"
          label={t('gameShell.menu.settings')}
          onClick={() => setModal('settings')}
          testId="webgame-menu-settings"
        />
        <MenuItem
          icon="bulletin"
          label={t('gameShell.dock.bulletin')}
          onClick={() => setModal('bulletin')}
          testId="webgame-menu-bulletin"
        />
        <MenuItem
          icon="help"
          label={t('gameShell.menu.help')}
          onClick={() => setModal('help')}
          testId="webgame-menu-help"
        />
        <MenuItem
          icon="newspaper"
          label={t('gameShell.menu.artworkCredits')}
          href={`${import.meta.env.BASE_URL.replace(/\/?$/, '/')}assets/entry-intro/v1/CREDITS.md`}
          newTab
          testId="webgame-menu-artwork-credits"
        />
        <MenuItem
          icon="privacy"
          label={t('gameShell.menu.betaPrivacy')}
          href={`${import.meta.env.BASE_URL.replace(/\/?$/, '/')}beta-privacy.html`}
          newTab
          testId="webgame-menu-beta-privacy"
        />
        <MenuItem
          icon="logout"
          label={signingOut ? t('gameShell.menu.signingOut') : t('gameShell.menu.signOut')}
          danger
          onClick={onSignOut}
          disabled={signingOut}
          loading={signingOut}
          testId="webgame-menu-sign-out"
        />
        <div className="relative grid grid-cols-[minmax(0,1fr)_44px] items-center gap-2">
          <MenuItem
            icon="delete"
            label={
              deletingAccount
                ? t('gameShell.menu.deletingAccount')
                : t('gameShell.menu.deleteAccount')
            }
            danger
            onClick={onDeleteAccount}
            disabled={deletingAccount || signingOut}
            loading={deletingAccount}
            testId="webgame-menu-delete-account"
          />
          <AccountDeletionInfo t={t} />
        </div>
      </div>
    </Modal>
  );
}

function AccountDeletionInfo({ t }: { t: ReturnType<typeof useTranslation>['t'] }) {
  const [visible, setVisible] = useState(false);
  const descriptionId = useId();
  return (
    <div
      onMouseEnter={() => setVisible(true)}
      onMouseLeave={(event) => {
        // Pointer movement must not dismiss information a keyboard user is reading.
        if (!event.currentTarget.contains(document.activeElement)) setVisible(false);
      }}
    >
      <button
        type="button"
        aria-label={t('gameShell.menu.accountDeletionInfo')}
        aria-expanded={visible}
        aria-controls={descriptionId}
        aria-describedby={visible ? descriptionId : undefined}
        data-testid="webgame-menu-deletion-info"
        onFocus={() => setVisible(true)}
        onBlur={() => setVisible(false)}
        onClick={() => setVisible(true)}
        onKeyDown={(event) => {
          if (event.key === 'Escape' && visible) {
            event.preventDefault();
            event.stopPropagation();
            setVisible(false);
          }
        }}
        className="grid h-11 w-11 place-items-center rounded-sm text-[#65412a] outline-none hover:bg-[#fff0bd] focus-visible:ring-4 focus-visible:ring-[#dca82a]"
      >
        <span
          aria-hidden="true"
          className="grid h-5 w-5 place-items-center rounded-full border-2 border-current font-serif text-xs font-bold"
        >
          i
        </span>
      </button>
      <p
        id={descriptionId}
        role="tooltip"
        hidden={!visible}
        data-testid="webgame-menu-deletion-disclosure"
        className="absolute bottom-[calc(100%+8px)] right-0 z-10 m-0 w-[360px] max-w-full border-2 border-[#7c4728] bg-[#fff9dc] p-3 text-xs font-normal leading-relaxed text-[#65412a] shadow-[3px_3px_0_rgba(36,20,13,.2)]"
      >
        {t('gameShell.menu.accountDeletionDisclosure')}
      </p>
    </div>
  );
}

function MenuItem({
  icon,
  label,
  badgeTone = 'neutral',
  onClick,
  href,
  newTab = false,
  danger = false,
  disabled = false,
  loading = false,
  testId,
}: {
  icon: IconName;
  label: string;
  badgeTone?: Tone;
  onClick?: () => void;
  href?: string;
  newTab?: boolean;
  danger?: boolean;
  disabled?: boolean;
  loading?: boolean;
  testId?: string;
}) {
  const className =
    'webgame-menu-item flex min-h-[48px] w-full items-center justify-start gap-3 border-[3px] border-[#24140d] bg-[#fff9dc] px-3 py-2 text-left text-xs font-black text-[#24140d] no-underline shadow-[inset_2px_2px_0_rgba(255,255,255,.28),inset_-2px_-2px_0_rgba(36,20,13,.28)] outline-none hover:bg-[#fff0bd] focus-visible:ring-4 focus-visible:ring-[#dca82a] disabled:cursor-not-allowed disabled:opacity-50';
  const content = (
    <>
      <Badge icon={icon} tone={danger ? 'red' : badgeTone} size="sm" />
      <span className="min-w-0 break-words [overflow-wrap:anywhere]">{label}</span>
    </>
  );

  if (href)
    return (
      <a
        href={href}
        target={newTab ? '_blank' : undefined}
        rel={newTab ? 'noopener noreferrer' : undefined}
        className={className}
        data-testid={testId}
      >
        {content}
      </a>
    );

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={className}
      data-testid={testId}
    >
      {content}
    </button>
  );
}

function HelpModal({ setModal }: { setModal: (modal: ModalName) => void }) {
  const { t } = useTranslation();

  return (
    <Modal
      title={t('gameShell.help.title')}
      onClose={() => setModal(null)}
      testId="webgame-modal-help"
    >
      <div className="grid gap-2">
        <Info title={t('gameShell.help.howToPlayTitle')} text={t('gameShell.help.howToPlayBody')} />
        <Info title={t('gameShell.help.mainLoopTitle')} text={t('gameShell.help.mainLoopBody')} />
      </div>
    </Modal>
  );
}

function PanelErrorBoundary({
  modal,
  onClose,
  children,
}: {
  modal: ModalName;
  onClose: () => void;
  children: ReactNode;
}) {
  const { i18n } = useTranslation();
  const copy = getErrorBoundaryCopy(i18n.resolvedLanguage);

  return (
    <ErrorBoundary
      resetKey={modal}
      onError={(error) => logDevelopmentError(`game-panel-boundary:${modal ?? 'unknown'}`, error)}
      fallback={({ reset }) => (
        <Modal title={copy.panelTitle} onClose={onClose} testId="webgame-panel-error">
          <div className="grid gap-3" role="alert">
            <p className="m-0 text-sm font-black leading-relaxed text-[#65412a]">
              {copy.panelBody}
            </p>
            <div className="grid gap-2 sm:grid-cols-2">
              <PixelButton tone="green" onClick={reset}>
                {copy.retry}
              </PixelButton>
              <PixelButton tone="paper" onClick={onClose}>
                {copy.close}
              </PixelButton>
            </div>
          </div>
        </Modal>
      )}
    >
      {children}
    </ErrorBoundary>
  );
}

function LoadingModal({ title, onClose }: { title: string; onClose: () => void }) {
  const { t } = useTranslation();

  return (
    <Modal title={title} onClose={onClose}>
      <Info title={t('gameShell.loading.title')} text={t('gameShell.loading.body')} />
    </Modal>
  );
}

function Toast({ message }: { message: string }) {
  const { t } = useTranslation();

  if (!message) return null;

  return (
    <div
      className="webgame-toast absolute right-4 z-40 border-[4px] border-[#24140d] bg-[#fff9dc] px-3 py-2 text-xs font-black text-[#24140d] shadow-[6px_6px_0_rgba(36,20,13,.22)]"
      role="status"
      aria-live="polite"
    >
      <Pill tone="green">{t('gameShell.toasts.badge')}</Pill>
      <span className="ml-2 text-[#65412a]">{message}</span>
    </div>
  );
}
