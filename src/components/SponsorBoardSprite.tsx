import { Container, Sprite, useApp } from '@pixi/react';
import { useEffect, useMemo, useRef, useState } from 'react';
import * as PIXI from 'pixi.js';
import {
  SPONSOR_BOARD_ASSET_URL,
  SPONSOR_BOARD_ARTWORK_FRAME,
  SPONSOR_BOARD_DISPLAY_HEIGHT,
  SPONSOR_BOARD_DISPLAY_WIDTH,
  getSponsorBoardPlacement,
} from './game-shell/sponsorBoard';
import type { SponsorRotation } from './game-shell/useSponsorRotation';
import { usePointerTap } from './pointerTap';
import {
  PartnerViewabilityGate,
  reportPartnerEvent,
  visibleAreaRatio,
} from './game-shell/partnerTelemetry';

export function SponsorBoardSprite({
  universityId,
  tileDim,
  onOpen,
  rotation,
}: {
  universityId: string;
  tileDim: number;
  onOpen: (campaignId?: string) => void;
  rotation?: SponsorRotation;
}) {
  const app = useApp();
  const tap = usePointerTap();
  const artworkRef = useRef<PIXI.Sprite>(null);
  const [loaded, setLoaded] = useState<{ id: string; url: string; texture: PIXI.Texture }>();
  const currentId = rotation?.currentCampaign?.id;
  // The small world-space sign uses transparent logos, never detailed posters.
  const currentUrl = rotation?.currentCampaign?.artworkUrl;
  const nextUrl = rotation?.nextCampaign?.artworkUrl;
  useEffect(() => {
    let cancelled = false;
    // fromURL also supports extensionless Convex storage URLs and reuses Pixi's cache.
    if (currentId && currentUrl) {
      void PIXI.Texture.fromURL(currentUrl)
        .then((texture) => {
          if (!cancelled && texture.valid) setLoaded({ id: currentId, url: currentUrl, texture });
        })
        .catch(() => {
          /* Keep a still-active previous image, or the board shell. */
        });
    }
    if (nextUrl && nextUrl !== currentUrl) {
      void PIXI.Texture.fromURL(nextUrl).catch(() => {
        /* Preloading is best effort. */
      });
    }
    return () => {
      cancelled = true;
    };
  }, [currentId, currentUrl, nextUrl]);
  const now = Date.now();
  const displayed =
    loaded &&
    rotation?.campaigns.some(
      (campaign) =>
        campaign.id === loaded.id &&
        campaign.artworkUrl === loaded.url &&
        campaign.startsAt <= now &&
        now < campaign.endsAt,
    )
      ? loaded
      : undefined;
  const displayedCampaign = rotation?.campaigns.find((campaign) => campaign.id === displayed?.id);
  useEffect(() => {
    if (!displayedCampaign?.metricsEnabled || !displayed) return;
    const gate = new PartnerViewabilityGate();
    const sample = () => {
      const sprite = artworkRef.current;
      const canvas = app.view as HTMLCanvasElement;
      let visible = false;
      if (
        sprite?.worldVisible &&
        sprite.worldAlpha > 0 &&
        canvas.isConnected &&
        document.visibilityState === 'visible' &&
        !document.querySelector('[role="dialog"]') &&
        Date.now() >= displayedCampaign.startsAt &&
        Date.now() < displayedCampaign.endsAt
      ) {
        const canvasRect = canvas.getBoundingClientRect();
        const bounds = sprite.getBounds();
        const sx = canvasRect.width / app.screen.width;
        const sy = canvasRect.height / app.screen.height;
        const rect = {
          x: canvasRect.x + bounds.x * sx,
          y: canvasRect.y + bounds.y * sy,
          width: bounds.width * sx,
          height: bounds.height * sy,
        };
        const left = Math.max(0, canvasRect.left),
          top = Math.max(0, canvasRect.top);
        visible =
          visibleAreaRatio(rect, {
            x: left,
            y: top,
            width: Math.max(0, Math.min(innerWidth, canvasRect.right) - left),
            height: Math.max(0, Math.min(innerHeight, canvasRect.bottom) - top),
          }) >= 0.5;
      }
      if (gate.sample(visible, performance.now()))
        reportPartnerEvent({ campaignId: displayedCampaign.id, kind: 'impression', source: 'map' });
    };
    const timer = window.setInterval(sample, 250);
    document.addEventListener('visibilitychange', sample);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', sample);
    };
  }, [
    app,
    displayed?.id,
    displayed?.url,
    displayedCampaign?.id,
    displayedCampaign?.metricsEnabled,
    displayedCampaign?.startsAt,
    displayedCampaign?.endsAt,
  ]);
  const artworkScale = displayed
    ? Math.min(
        SPONSOR_BOARD_ARTWORK_FRAME.width / displayed.texture.width,
        SPONSOR_BOARD_ARTWORK_FRAME.height / displayed.texture.height,
      )
    : 0;
  const placement = getSponsorBoardPlacement(universityId);
  const boardTexture = useMemo(
    () =>
      PIXI.Texture.from(SPONSOR_BOARD_ASSET_URL, {
        scaleMode: PIXI.SCALE_MODES.NEAREST,
      }),
    [],
  );
  const hitArea = useMemo(
    () =>
      new PIXI.Rectangle(
        -SPONSOR_BOARD_DISPLAY_WIDTH / 2,
        -SPONSOR_BOARD_DISPLAY_HEIGHT,
        SPONSOR_BOARD_DISPLAY_WIDTH,
        SPONSOR_BOARD_DISPLAY_HEIGHT,
      ),
    [],
  );

  if (!placement) return null;

  const stopPointer = (event: PIXI.FederatedPointerEvent) => {
    event.stopPropagation();
  };
  const openBoard = (event: PIXI.FederatedPointerEvent) => {
    if (!tap.up(event)) return;
    const stillActive = rotation?.campaigns.some(
      (campaign) =>
        campaign.id === displayed?.id &&
        campaign.startsAt <= Date.now() &&
        Date.now() < campaign.endsAt,
    );
    onOpen(stillActive ? displayed?.id : undefined);
  };

  return (
    <Container
      name="sponsor-board"
      zIndex={placement.y * tileDim}
      x={placement.x * tileDim}
      y={placement.y * tileDim}
      eventMode="static"
      hitArea={hitArea}
      cursor="pointer"
      pointerdown={tap.down}
      pointermove={tap.move}
      pointerup={openBoard}
      pointerupoutside={tap.cancel}
      pointercancel={tap.cancel}
      pointertap={stopPointer}
    >
      <Sprite
        texture={boardTexture}
        x={-SPONSOR_BOARD_DISPLAY_WIDTH / 2}
        y={-SPONSOR_BOARD_DISPLAY_HEIGHT}
        width={SPONSOR_BOARD_DISPLAY_WIDTH}
        height={SPONSOR_BOARD_DISPLAY_HEIGHT}
      />
      {displayed && (
        <Sprite
          ref={artworkRef}
          name={`sponsor-artwork:${displayed.id}`}
          texture={displayed.texture}
          // ATOX's supplied mark is white; tint only that built-in monochrome asset
          // so it remains legible on the light wooden sign without a background box.
          tint={displayed.url === '/ai-town/assets/supporters/atox.png' ? 0x493a2b : 0xffffff}
          anchor={0.5}
          x={SPONSOR_BOARD_ARTWORK_FRAME.x + SPONSOR_BOARD_ARTWORK_FRAME.width / 2}
          y={SPONSOR_BOARD_ARTWORK_FRAME.y + SPONSOR_BOARD_ARTWORK_FRAME.height / 2}
          scale={artworkScale}
          eventMode="none"
        />
      )}
    </Container>
  );
}
