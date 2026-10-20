import { GoldieNpc } from './goldie/GoldieNpc';
import { getGoldiePosition } from './goldie/position';
import * as PIXI from 'pixi.js';
import { Container, Sprite, Text, useApp } from '@pixi/react';
import { Player, SelectElement } from './Player.tsx';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { CampusLightingLayer } from './CampusLightingLayer';
import { CampusNightArtwork } from './CampusNightArtwork';
import { getStreetlightPlacements } from './game-shell/streetlights';
import { PixiStaticMap } from './PixiStaticMap.tsx';
import PixiViewport from './PixiViewport.tsx';
import { Viewport } from 'pixi-viewport';
import { Id } from '../../convex/_generated/dataModel';
import { createMovementRequestId, useSendInputOutcome } from '../hooks/sendInput.ts';
import { toastOnError } from '../toasts.ts';
import { DebugPath } from './DebugPath.tsx';
import { PositionIndicator } from './PositionIndicator.tsx';
import { SHOW_DEBUG_UI } from './Game.tsx';
import { ServerGame } from '../hooks/serverGame.ts';
import { GameId } from '../../convex/aiTown/ids.ts';
import { useTranslation } from 'react-i18next';
import { PATHFINDING_TIMEOUT } from '../../convex/constants.ts';
import { toast } from 'react-toastify';
import type { CampusIdentityArgs } from './game-shell/campusIdentity.ts';
import { SponsorBoardSprite } from './SponsorBoardSprite.tsx';
import type { SponsorRotation } from './game-shell/useSponsorRotation';
import {
  getSocialStationConfig,
  getSocialStationCategory,
  IDLE_SOCIAL_STATION_STATE,
  type SocialStationState,
} from './game-shell/socialStation.ts';
import { PetCompanion } from './pet-adventure/PetCompanion.tsx';
import { PET_METRO_ANCHOR } from '../../data/petAdventure/game';
import { TOWN_TODAY_PAVILION } from '../../data/townTodayPavilion';
import { TownTodayPavilion } from './TownTodayPavilion';
import { cancelPointerTapsForCamera, usePointerTap } from './pointerTap';

import { CameraFollowControl, installCameraFollow } from './cameraFollow';

const CAMERA_INTRO_HOLD_MS = 700;
const CAMERA_INTRO_ZOOM_MS = 900;
const CAMERA_FOCUS_SCALE = 1.5;
const CAMERA_OVERVIEW_COVER_PADDING = 1.02;

const prefersReducedCameraMotion = () =>
  typeof window !== 'undefined' &&
  window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;

function useLoadedTexture(path: string) {
  const [texture, setTexture] = useState<PIXI.Texture | null>(null);

  useEffect(() => {
    let cancelled = false;
    let pending = false;
    setTexture(null);
    const load = async () => {
      if (cancelled || pending || !window.navigator.onLine) return;
      pending = true;
      try {
        const loadedTexture = await PIXI.Assets.load<PIXI.Texture>(path);
        if (!cancelled) setTexture(loadedTexture);
      } catch {
        // An interrupted asset request must not become an unhandled rejection.
        // Pixi removes failed loads from its cache; retry when connectivity returns.
      } finally {
        pending = false;
      }
    };
    void load();
    const onOnline = () => {
      void load();
    };
    window.addEventListener('online', onOnline);
    return () => {
      cancelled = true;
      window.removeEventListener('online', onOnline);
    };
  }, [path]);

  return texture;
}

export const PixiGame = (props: {
  inputBlocked?: boolean;
  worldId: Id<'worlds'>;
  engineId: Id<'engines'>;
  game: ServerGame;
  historicalTime: number | undefined;
  worldRunning?: boolean;
  goldieBusy?: boolean;
  goldieMarker?: '!' | '?' | null;
  width: number;
  height: number;
  setSelectedElement: SelectElement;
  currentPlayerId?: GameId<'players'>;
  followPlayerId?: GameId<'players'>;
  cameraFollowRequest?: number;
  onManualMove?: () => void;
  campusIdentityArgs?: CampusIdentityArgs;
  universityId?: string;
  streetlightIntensity?: number;
  nightArtworkUrl?: string;
  sponsorBoardEnabled?: boolean;
  onOpenSponsorBoard?: (campaignId?: string) => void;
  sponsorRotation?: SponsorRotation;
  socialStationState?: SocialStationState;
  onSocialStationClick?: () => void;
  onOpenTownToday?: () => void;
  onOpenGoldie?: () => void;
  locateRequest?: number;
  locateGoldieRequest?: number;
  viewMode?: 'player' | 'visitor-overview';
  onLockedInteraction?: () => void;
  petCompanion?: { species: string; name: string; departing?: boolean; greeting?: boolean };
  onPetClick?: () => void;
  onPetMetroClick?: () => void;
  onPetDepartureComplete?: () => void;
}) => {
  const { t, i18n } = useTranslation();
  const { width, height, tileDim } = props.game.worldMap;
  const worldPixelWidth = width * tileDim;
  const worldPixelHeight = height * tileDim;
  const newspaperTexture = useLoadedTexture(TOWN_TODAY_PAVILION.newspaper.path);
  const newspaperArt = useMemo(() => {
    if (!newspaperTexture) return null;
    const { x, y, width, height } = TOWN_TODAY_PAVILION.newspaper.frame;
    return new PIXI.Texture(newspaperTexture.baseTexture, new PIXI.Rectangle(x, y, width, height));
  }, [newspaperTexture]);
  useEffect(() => () => newspaperArt?.destroy(false), [newspaperArt]);
  const metroTexture = useLoadedTexture(
    '/ai-town/assets/pet-adventure/maps/thu-metro-entrance.png',
  );
  // Runtime crop removes the source's transparent export padding, not map pixels.
  const metroArt = useMemo(
    () =>
      metroTexture
        ? new PIXI.Texture(metroTexture.baseTexture, new PIXI.Rectangle(56, 58, 136, 145))
        : null,
    [metroTexture],
  );
  useEffect(() => () => metroArt?.destroy(false), [metroArt]);
  const metroTap = usePointerTap();
  const socialStationTap = usePointerTap();
  const metroLabelStyle = useMemo(
    () =>
      new PIXI.TextStyle({
        fontFamily: 'monospace',
        fontSize: 10,
        fontWeight: 'bold',
        fill: '#fff9dc',
        stroke: '#24140d',
        strokeThickness: 3,
      }),
    [],
  );
  const coverOverviewScale = Math.max(
    props.width / worldPixelWidth,
    props.height / worldPixelHeight,
  );
  const cameraOverviewScale =
    Number.isFinite(coverOverviewScale) && coverOverviewScale > 0
      ? coverOverviewScale * CAMERA_OVERVIEW_COVER_PADDING
      : CAMERA_FOCUS_SCALE;
  // Visitor mode shares the normal camera's cover scale so the campus fills
  // the viewport instead of shrinking to reveal blue canvas gutters.
  const visitorOverviewScale = cameraOverviewScale;
  const visitorOverview = props.viewMode === 'visitor-overview';
  const viewportMinScale = cameraOverviewScale;
  const cameraFocusScale = Math.max(CAMERA_FOCUS_SCALE, viewportMinScale);

  // PIXI setup.
  const pixiApp = useApp();
  const viewportRef = useRef<Viewport | undefined>();
  const displayedPlayerRef = useRef<PIXI.Container | null>(null);
  const cameraFollowControl = useMemo(() => new CameraFollowControl(), []);
  const playedCameraIntroKeyRef = useRef<string | null>(null);
  const activeCameraIntroKeyRef = useRef<string | null>(null);
  const [cameraIntroActive, setCameraIntroActive] = useState(false);
  const socialStation = useMemo(
    () => getSocialStationConfig(props.universityId ?? 'default_town'),
    [props.universityId],
  );
  const socialStationState = props.socialStationState ?? IDLE_SOCIAL_STATION_STATE;
  const [socialStationNotificationFrame, setSocialStationNotificationFrame] = useState(0);
  const [socialStationWaveFrame, setSocialStationWaveFrame] = useState(0);
  const visibleSocialCategory = getSocialStationCategory(socialStationState);
  const socialStationAssetPath = visibleSocialCategory
    ? socialStation.assets.categories[visibleSocialCategory]
    : socialStation.assets.idle;
  const socialStationTexture = useLoadedTexture(socialStationAssetPath);
  const socialStationEnvelopeTexture = useLoadedTexture(socialStation.assets.envelope);
  const socialStationWaveTexture = useLoadedTexture(
    socialStation.assets.waves[socialStationWaveFrame % 2],
  );
  useEffect(() => {
    setSocialStationNotificationFrame(0);
    if ((socialStationState.responseActivityCount ?? 0) <= 0) return;
    const interval = window.setInterval(
      () => setSocialStationNotificationFrame((frame) => frame + 1),
      420,
    );
    return () => window.clearInterval(interval);
  }, [socialStationState.responseActivityCount]);

  useEffect(() => {
    setSocialStationWaveFrame(0);
    if (!socialStationState.hasActiveCard) return;
    const interval = window.setInterval(() => setSocialStationWaveFrame((frame) => frame + 1), 560);
    return () => window.clearInterval(interval);
  }, [socialStationState.hasActiveCard]);

  const humanPlayerId = props.currentPlayerId;
  useEffect(() => {
    const viewport = viewportRef.current;
    const player = props.currentPlayerId && props.game.world.players.get(props.currentPlayerId);
    if (!viewport || !player || cameraIntroActive) return;
    // Wide-screen edge clamping shifts the visible center away from the station.
    // When resizing at the entrance, retain the destination rather than that shifted center.
    if (
      Math.hypot(player.position.x - PET_METRO_ANCHOR.x, player.position.y - PET_METRO_ANCHOR.y) < 4
    ) {
      viewport.moveCenter(
        displayedPlayerRef.current?.x ?? (player.position.x + 0.5) * tileDim,
        displayedPlayerRef.current?.y ?? (player.position.y + 0.5) * tileDim,
      );
      viewport.plugins.remove('clamp');
      viewport.clamp({ direction: 'all', underflow: 'center' });
    }
  }, [props.width, props.height, cameraIntroActive]);
  const goldiePosition = useMemo(
    () => getGoldiePosition(props.game.worldMap, props.universityId ?? 'default_town'),
    [props.game.worldMap, props.universityId],
  );
  useEffect(() => {
    if (!props.locateRequest || !props.currentPlayerId) return;
    const player = props.game.world.players.get(props.currentPlayerId);
    if (player && viewportRef.current) {
      if (activeCameraIntroKeyRef.current)
        playedCameraIntroKeyRef.current = activeCameraIntroKeyRef.current;
      activeCameraIntroKeyRef.current = null;
      setCameraIntroActive(false);
      cameraFollowControl.resume();
      viewportRef.current.plugins.remove('animate');
      viewportRef.current.setZoom(cameraFocusScale, true);
      viewportRef.current.moveCenter(
        displayedPlayerRef.current?.x ?? (player.position.x + 0.5) * tileDim,
        displayedPlayerRef.current?.y ?? (player.position.y + 0.5) * tileDim,
      );
    }
  }, [props.locateRequest]);

  useEffect(() => {
    if (!props.locateGoldieRequest || !goldiePosition || !viewportRef.current) return;
    if (activeCameraIntroKeyRef.current)
      playedCameraIntroKeyRef.current = activeCameraIntroKeyRef.current;
    activeCameraIntroKeyRef.current = null;
    setCameraIntroActive(false);
    cameraFollowControl.pause();
    viewportRef.current.plugins.remove('animate');
    viewportRef.current.setZoom(cameraFocusScale, true);
    viewportRef.current.moveCenter(
      goldiePosition.x * props.game.worldMap.tileDim,
      goldiePosition.y * props.game.worldMap.tileDim,
    );
  }, [props.locateGoldieRequest]);

  const moveTo = useSendInputOutcome(
    props.engineId,
    'moveTo',
    PATHFINDING_TIMEOUT,
    props.campusIdentityArgs,
  );

  useEffect(() => {
    const canvas = pixiApp.view as HTMLCanvasElement;
    canvas.tabIndex = humanPlayerId ? 0 : -1;
    canvas.setAttribute(
      'aria-label',
      i18n.resolvedLanguage?.startsWith('en')
        ? 'Campus map. Use arrow keys to move.'
        : '校园地图。可以用方向键移动。',
    );
    const onKeyDown = (event: KeyboardEvent) => {
      const delta = (
        { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] } as Record<
          string,
          number[]
        >
      )[event.key];
      if (
        props.inputBlocked ||
        !delta ||
        !humanPlayerId ||
        event.altKey ||
        event.ctrlKey ||
        event.metaKey
      )
        return;
      event.preventDefault();
      const player = props.game.world.players.get(humanPlayerId);
      if (!player || event.repeat || cameraIntroActive) return;
      cameraFollowControl.resume();
      props.onManualMove?.();
      props.setSelectedElement(undefined);
      const destination = {
        x: Math.round(player.position.x) + delta[0],
        y: Math.round(player.position.y) + delta[1],
      };
      const submitMove = async () => {
        if (props.game.localMovement) {
          return {
            outcome: {
              status: 'completed' as const,
              value: props.game.localMovement.moveTo(destination),
            },
          };
        }
        return moveTo({
          playerId: humanPlayerId,
          destination,
          movementRequestId: createMovementRequestId(),
        });
      };
      void toastOnError(submitMove(), {
        fallback: t('gameShell.map.movementFailed'),
        language: i18n.resolvedLanguage,
      });
    };
    canvas.addEventListener('keydown', onKeyDown);
    return () => {
      canvas.removeEventListener('keydown', onKeyDown);
    };
  }, [
    pixiApp,
    props.inputBlocked,
    humanPlayerId,
    props.game,
    props.onManualMove,
    props.setSelectedElement,
    moveTo,
    cameraIntroActive,
    i18n.resolvedLanguage,
    t,
  ]);

  // Interaction for clicking on the world to navigate.
  const mapTap = usePointerTap();
  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    const cancelTaps = () => cancelPointerTapsForCamera(document);
    viewport.on('drag-start', cancelTaps);
    viewport.on('pinch-start', cancelTaps);
    return () => {
      viewport.off('drag-start', cancelTaps);
      viewport.off('pinch-start', cancelTaps);
    };
  }, [pixiApp]);
  const suppressNextMapNavigationRef = useRef(false);
  const onMapPointerDown = (e: PIXI.FederatedPointerEvent) => {
    if (props.inputBlocked) {
      mapTap.cancel();
      return;
    }
    // A completed station press leaves this guard armed in case Pixi emits a
    // bubbled pointerup. A genuine new map press starts a fresh gesture.
    suppressNextMapNavigationRef.current = false;
    if (props.viewMode === 'visitor-overview') {
      mapTap.down(e);
      return;
    }
    if (cameraIntroActive) mapTap.cancel();
    else mapTap.down(e);
  };

  const [lastDestination, setLastDestination] = useState<{
    x: number;
    y: number;
    t: number;
  } | null>(null);
  const onMapPointerUp = async (e: PIXI.FederatedPointerEvent) => {
    if (props.inputBlocked) {
      mapTap.cancel();
      return;
    }
    if (suppressNextMapNavigationRef.current) {
      suppressNextMapNavigationRef.current = false;
      mapTap.cancel();
      return;
    }
    // A release over the map after an entity press must never navigate.
    if (!mapTap.up(e)) return;
    if (props.viewMode === 'visitor-overview') {
      props.onLockedInteraction?.();
      return;
    }
    if (cameraIntroActive) {
      return;
    }
    if (!humanPlayerId) {
      return;
    }
    cameraFollowControl.resume();
    props.onManualMove?.();
    props.setSelectedElement(undefined);
    const viewport = viewportRef.current;
    if (!viewport) {
      return;
    }
    const gameSpacePx = viewport.toWorld(e.screenX, e.screenY);
    const tileDim = props.game.worldMap.tileDim;
    const gameSpaceTiles = {
      x: gameSpacePx.x / tileDim,
      y: gameSpacePx.y / tileDim,
    };
    setLastDestination({ t: Date.now(), ...gameSpaceTiles });
    const roundedTiles = {
      x: Math.floor(gameSpaceTiles.x),
      y: Math.floor(gameSpaceTiles.y),
    };
    console.log(`Moving to ${JSON.stringify(roundedTiles)}`);
    const submitMove = async () => {
      if (props.game.localMovement) {
        return {
          outcome: {
            status: 'completed' as const,
            value: props.game.localMovement.moveTo(roundedTiles),
          },
        };
      }
      return moveTo({
        playerId: humanPlayerId,
        destination: roundedTiles,
        movementRequestId: createMovementRequestId(),
      });
    };
    const result = await toastOnError(submitMove(), {
      fallback: t('gameShell.map.movementFailed'),
      language: i18n.resolvedLanguage,
    });
    if (result.ok && result.value.outcome.status === 'pending') {
      toast.info(t('gameShell.contacts.movementDelayed'));
    }
  };
  const socialStationHitArea = useMemo(
    () => new PIXI.Rectangle(-tileDim, -tileDim * 3, tileDim * 2, tileDim * 3),
    [tileDim],
  );
  const players = [...props.game.world.players.values()];
  const npcIds = new Set([...props.game.world.agents.values()].map((agent) => agent.playerId));

  useEffect(() => {
    if (!visitorOverview || !viewportRef.current) return;
    const viewport = viewportRef.current;
    viewport.plugins.remove('animate');
    viewport.setZoom(visitorOverviewScale, true);
    viewport.moveCenter(worldPixelWidth / 2, worldPixelHeight / 2);
  }, [visitorOverview, visitorOverviewScale, worldPixelHeight, worldPixelWidth]);

  // First show the map context, then settle into the normal player-centered view.
  useEffect(() => {
    if (!viewportRef.current || humanPlayerId === undefined) return;
    const introKey = `${props.worldId}:${humanPlayerId}`;
    if (
      playedCameraIntroKeyRef.current === introKey ||
      activeCameraIntroKeyRef.current === introKey
    ) {
      return;
    }

    const humanPlayer = props.game.world.players.get(humanPlayerId)!;
    const viewport = viewportRef.current;
    const playerPosition = new PIXI.Point(
      humanPlayer.position.x * tileDim,
      humanPlayer.position.y * tileDim,
    );

    const finishIntro = () => {
      if (activeCameraIntroKeyRef.current !== introKey) {
        return;
      }
      activeCameraIntroKeyRef.current = null;
      playedCameraIntroKeyRef.current = introKey;
      setCameraIntroActive(false);
    };

    if (prefersReducedCameraMotion()) {
      viewport.plugins.remove('animate');
      viewport.setZoom(cameraFocusScale, true);
      viewport.moveCenter(playerPosition);
      playedCameraIntroKeyRef.current = introKey;
      activeCameraIntroKeyRef.current = null;
      setCameraIntroActive(false);
      return;
    }

    activeCameraIntroKeyRef.current = introKey;
    setCameraIntroActive(true);
    viewport.plugins.remove('animate');
    viewport.setZoom(cameraOverviewScale, true);
    viewport.moveCenter(worldPixelWidth / 2, worldPixelHeight / 2);

    let cancelled = false;
    let introFrame: number | undefined;
    let secondIntroFrame: number | undefined;
    let holdTimeout: number | undefined;
    let fallbackTimeout: number | undefined;
    const startIntro = () => {
      if (cancelled || activeCameraIntroKeyRef.current !== introKey) {
        return;
      }
      viewport.plugins.remove('animate');
      viewport.setZoom(cameraOverviewScale, true);
      viewport.moveCenter(worldPixelWidth / 2, worldPixelHeight / 2);

      holdTimeout = window.setTimeout(() => {
        if (cancelled || activeCameraIntroKeyRef.current !== introKey) return;
        viewport.animate({
          position: playerPosition,
          scale: cameraFocusScale,
          time: CAMERA_INTRO_ZOOM_MS,
          callbackOnComplete: finishIntro,
        });
      }, CAMERA_INTRO_HOLD_MS);
      fallbackTimeout = window.setTimeout(
        finishIntro,
        CAMERA_INTRO_HOLD_MS + CAMERA_INTRO_ZOOM_MS + 150,
      );
    };

    void PIXI.Assets.load(props.game.worldMap.tileSetUrl)
      .catch(() => undefined)
      .then(() => {
        if (cancelled) {
          return;
        }
        introFrame = window.requestAnimationFrame(() => {
          secondIntroFrame = window.requestAnimationFrame(startIntro);
        });
      });

    return () => {
      cancelled = true;
      if (introFrame !== undefined) {
        window.cancelAnimationFrame(introFrame);
      }
      if (secondIntroFrame !== undefined) {
        window.cancelAnimationFrame(secondIntroFrame);
      }
      window.clearTimeout(holdTimeout);
      window.clearTimeout(fallbackTimeout);
      if (activeCameraIntroKeyRef.current === introKey) {
        activeCameraIntroKeyRef.current = null;
        setCameraIntroActive(false);
      }
    };
  }, [
    humanPlayerId,
    props.worldId,
    props.game.worldMap.tileSetUrl,
    tileDim,
    cameraOverviewScale,
    cameraFocusScale,
    worldPixelHeight,
    worldPixelWidth,
  ]);

  // The ref exposes exactly the pose being rendered, including historical interpolation.
  // Keep changing guards outside the ticker closure; following adds no per-frame React state.
  const followBlockedRef = useRef(true);
  useLayoutEffect(() => {
    followBlockedRef.current = cameraIntroActive || visitorOverview || !!props.inputBlocked || !humanPlayerId;
  }, [cameraIntroActive, visitorOverview, props.inputBlocked, humanPlayerId]);
  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    return installCameraFollow({
      viewport, ticker: pixiApp.ticker, control: cameraFollowControl,
      target: () => displayedPlayerRef.current,
      blocked: () => followBlockedRef.current || document.visibilityState === 'hidden',
      reducedMotion: prefersReducedCameraMotion,
    });
  }, [pixiApp, cameraFollowControl]);
  useEffect(() => {
    cameraFollowControl.resume();
  }, [humanPlayerId, cameraFollowControl]);
  useEffect(() => {
    if (props.cameraFollowRequest) cameraFollowControl.resume();
  }, [props.cameraFollowRequest, cameraFollowControl]);
  useEffect(() => {
    if (props.followPlayerId) cameraFollowControl.resume();
  }, [props.followPlayerId, cameraFollowControl]);

  return (
    <PixiViewport
      app={pixiApp}
      screenWidth={props.width}
      screenHeight={props.height}
      worldWidth={worldPixelWidth}
      worldHeight={worldPixelHeight}
      minScale={viewportMinScale}
      interactive={!props.inputBlocked}
      viewportRef={viewportRef}
    >
      <PixiStaticMap
        map={props.game.worldMap}
        onpointerup={onMapPointerUp}
        onpointerdown={onMapPointerDown}
        onpointermove={mapTap.move}
        onpointerupoutside={mapTap.cancel}
        onpointercancel={mapTap.cancel}
      />
      {props.nightArtworkUrl ? (
        <CampusNightArtwork
          url={props.nightArtworkUrl}
          map={props.game.worldMap}
          intensity={props.streetlightIntensity ?? 0}
        />
      ) : (
        <CampusLightingLayer
          placements={getStreetlightPlacements(props.universityId, props.game.worldMap.tileSetUrl)}
          tileDim={tileDim}
          intensity={props.streetlightIntensity ?? 0}
        />
      )}
      {socialStationState.hasActiveCard && socialStationWaveTexture && (
        <Sprite
          texture={socialStationWaveTexture}
          x={socialStation.tile.x * tileDim}
          y={socialStation.tile.y * tileDim}
          width={tileDim * 3}
          height={tileDim * 3}
          anchor={[0.5, 1]}
          eventMode="none"
        />
      )}
      <Container name="campus-entities" sortableChildren>
        {props.universityId === 'thu_town' && props.onOpenTownToday && (
          <TownTodayPavilion
            texture={newspaperArt}
            tileDim={tileDim}
            onOpen={() => {
              suppressNextMapNavigationRef.current = true;
              if (!props.inputBlocked) props.onOpenTownToday?.();
            }}
          />
        )}
        {goldiePosition && (
          <GoldieNpc
            historicalTime={props.historicalTime}
            worldRunning={props.worldRunning}
            busy={props.goldieBusy}
            marker={props.goldieMarker}
            x={(goldiePosition.x + 0.5) * tileDim}
            y={(goldiePosition.y + 0.5) * tileDim}
            name={i18n.resolvedLanguage?.startsWith('en') ? 'Goldie' : '小金'}
            onOpen={() => {
              suppressNextMapNavigationRef.current = true;
              if (props.inputBlocked) return;
              if (props.viewMode === 'visitor-overview') props.onLockedInteraction?.();
              else props.onOpenGoldie?.();
            }}
          />
        )}
        {props.sponsorBoardEnabled && props.onOpenSponsorBoard && props.universityId && (
          <SponsorBoardSprite
            universityId={props.universityId}
            tileDim={tileDim}
            onOpen={(campaignId) => {
              if (!props.inputBlocked) props.onOpenSponsorBoard?.(campaignId);
            }}
            rotation={props.sponsorRotation}
          />
        )}
        {socialStationTexture && (
          <Container
            name="signal-station"
            zIndex={socialStation.tile.y * tileDim}
            x={socialStation.tile.x * tileDim}
            y={socialStation.tile.y * tileDim}
            eventMode="static"
            cursor="pointer"
            hitArea={socialStationHitArea}
            pointerdown={(event: PIXI.FederatedPointerEvent) => {
              suppressNextMapNavigationRef.current = true;
              mapTap.cancel();
              if (!props.inputBlocked) socialStationTap.down(event);
            }}
            pointermove={socialStationTap.move}
            pointerup={(event: PIXI.FederatedPointerEvent) => {
              if (socialStationTap.up(event) && !props.inputBlocked) props.onSocialStationClick?.();
            }}
            pointerupoutside={socialStationTap.cancel}
            pointercancel={socialStationTap.cancel}
          >
            <Sprite
              texture={socialStationTexture}
              width={tileDim * 2}
              height={tileDim * 3}
              anchor={[0.5, 1]}
              eventMode="none"
            />
          </Container>
        )}
        {(socialStationState.responseActivityCount ?? 0) > 0 && socialStationEnvelopeTexture && (
          <Sprite
            texture={socialStationEnvelopeTexture}
            zIndex={worldPixelHeight + tileDim * 3}
            x={(socialStation.tile.x + 0.75) * tileDim}
            y={
              (socialStation.tile.y - 2.05 - (socialStationNotificationFrame % 2) * 0.12) * tileDim
            }
            width={tileDim * 2}
            height={tileDim * 2}
            anchor={[0.5, 0.5]}
            eventMode="none"
          />
        )}
        {players.map(
          (p) =>
            // Routing diagnostics must not remain over the finished campus scene.
            SHOW_DEBUG_UI && <DebugPath key={`path-${p.id}`} player={p} tileDim={tileDim} />,
        )}
        {lastDestination && <PositionIndicator destination={lastDestination} tileDim={tileDim} />}
        {players.map((p) => (
          <Player
            key={`player-${p.id}`}
            game={props.game}
            player={p}
            worldId={props.worldId}
            displayedContainerRef={p.id === humanPlayerId ? displayedPlayerRef : undefined}
            isViewer={p.id === humanPlayerId}
            onClick={props.setSelectedElement}
            historicalTime={props.historicalTime}
            showNameLabel={visitorOverview || npcIds.has(p.id)}
          />
        ))}
        {props.onPetMetroClick && metroArt && (
          <Container
            name="pet-metro"
            x={PET_METRO_ANCHOR.x * tileDim}
            y={PET_METRO_ANCHOR.y * tileDim}
            zIndex={PET_METRO_ANCHOR.y * tileDim}
            eventMode="static"
            cursor="pointer"
            pointerdown={(event: PIXI.FederatedPointerEvent) => {
              suppressNextMapNavigationRef.current = true;
              mapTap.cancel();
              if (!props.inputBlocked) metroTap.down(event);
            }}
            pointermove={metroTap.move}
            pointerup={(event: PIXI.FederatedPointerEvent) => {
              if (metroTap.up(event) && !props.inputBlocked) props.onPetMetroClick?.();
            }}
            pointerupoutside={metroTap.cancel}
            pointercancel={metroTap.cancel}
          >
            <Sprite
              texture={metroArt}
              width={tileDim * 2.8}
              height={tileDim * 3}
              anchor={[0.5, 1]}
            />
            <Text
              text={i18n.resolvedLanguage?.startsWith('zh') ? '地铁 · 五道口' : 'Metro · Wudaokou'}
              y={-tileDim * 3.1}
              anchor={[0.5, 1]}
              style={metroLabelStyle}
            />
          </Container>
        )}
        {props.petCompanion && humanPlayerId && props.game.world.players.get(humanPlayerId) && (
          <PetCompanion
            species={props.petCompanion.species}
            name={props.petCompanion.name}
            departing={props.petCompanion.departing}
            greeting={props.petCompanion.greeting}
            player={props.game.world.players.get(humanPlayerId)!}
            tileDim={tileDim}
            worldMap={props.game.worldMap}
            historicalTime={props.historicalTime}
            locationHistory={props.game.world.historicalLocations?.get(humanPlayerId)}
            onClick={() => {
              if (!props.inputBlocked) props.onPetClick?.();
            }}
            onDepartureComplete={props.onPetDepartureComplete}
          />
        )}
      </Container>
    </PixiViewport>
  );
};
export default PixiGame;
