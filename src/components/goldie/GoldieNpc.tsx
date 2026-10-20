import { Container, Text, useTick } from '@pixi/react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Rectangle, TextStyle, type FederatedPointerEvent } from 'pixi.js';
import { Character } from '../Character';
import { usePointerTap } from '../pointerTap';
import {
  GOLDIE_STANDING,
  GOLDIE_TEXTURE,
  GOLDIE_FRAME_SIZE,
  GOLDIE_FOOT_BASELINE,
  goldieSpritesheet,
  GOLDIE_WAVE_TEXTURE,
  goldieWaveSpritesheet,
} from '../../../data/goldie';
import { advanceGoldieClock, createGoldieClock, goldiePose } from './idleMotion';
const markerStyle = new TextStyle({
  fontFamily: 'monospace',
  fontSize: 19,
  fontWeight: 'bold',
  fill: '#ffdf77',
  stroke: '#412711',
  strokeThickness: 4,
});
const hitArea = new Rectangle(-24, -44, 48, 60);
/** Service NPC, deliberately separate from the governance roster and AI engine. */
export function GoldieNpc({
  x,
  y,
  onOpen,
  name = '小金',
  displaySize = 32,
  marker,
  worldRunning = false,
  historicalTime,
  busy = false,
}: {
  x: number;
  y: number;
  onOpen: () => void;
  name?: string;
  displaySize?: number;
  marker?: '!' | '?' | null;
  worldRunning?: boolean;
  historicalTime?: number;
  busy?: boolean;
}) {
  const clock = useRef(createGoldieClock());
  const bucket = useRef(-1);
  const clickedAt = useRef(-Infinity);
  const tap = usePointerTap();
  const [pose, setPose] = useState({ frame: 0, scaleY: 1 });
  const [waveReady, setWaveReady] = useState(false);
  const fallback = !waveReady;
  const textureError = useCallback(() => setWaveReady(false), []);
  useEffect(() => {
    // Pixi can parse a sheet before its image finishes loading. Keep the original
    // visible until the new atlas actually loads, including on a failed request.
    const image = new Image();
    image.onload = () => setWaveReady(true);
    image.src = `${import.meta.env.BASE_URL.replace(/\/?$/, '/')}${GOLDIE_WAVE_TEXTURE.slice(1)}`;
    return () => {
      image.onload = null;
    };
  }, []);
  const [markerScale, setMarkerScale] = useState(1);
  useEffect(() => {
    if (!marker || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setMarkerScale(1);
      return;
    }
    setMarkerScale(1.15);
    const timer = window.setTimeout(() => setMarkerScale(1), 240);
    return () => window.clearTimeout(timer);
  }, [marker]);
  const [available, setAvailable] = useState(false);
  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => {
      clock.current.active = false;
      setAvailable(!document.hidden && navigator.onLine && !media.matches);
      if (media.matches) setPose({ frame: 0, scaleY: 1 });
    };
    update();
    document.addEventListener('visibilitychange', update);
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    media.addEventListener('change', update);
    return () => {
      document.removeEventListener('visibilitychange', update);
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
      media.removeEventListener('change', update);
    };
  }, []);
  useTick(() => {
    const active =
      worldRunning &&
      available &&
      !busy &&
      !fallback &&
      performance.now() - clickedAt.current > 1000;
    const elapsed = advanceGoldieClock(clock.current, historicalTime, active);
    const nextBucket = Math.floor(elapsed / 100);
    if (active && nextBucket !== bucket.current) {
      bucket.current = nextBucket;
      setPose(goldiePose(nextBucket * 100));
    }
  });
  return (
    <Container
      name="goldie-npc"
      x={x}
      y={y}
      zIndex={y + 16}
      eventMode="static"
      cursor="pointer"
      hitArea={hitArea}
      pointerdown={tap.down}
      pointermove={tap.move}
      pointerup={(event: FederatedPointerEvent) => {
        if (!tap.up(event)) return;
        clickedAt.current = performance.now();
        onOpen();
      }}
      pointerupoutside={tap.cancel}
      pointercancel={tap.cancel}
    >
      {marker && (
        <Text
          text={marker}
          anchor={{ x: 0.5, y: 1 }}
          x={0}
          y={-displaySize - 3}
          scale={markerScale}
          style={markerStyle}
        />
      )}
      <Character
        key={fallback ? 'standing' : 'wave'}
        characterKey={fallback ? 'service:goldie:v2' : 'service:goldie:v3'}
        textureUrl={`${import.meta.env.BASE_URL.replace(/\/?$/, '/')}${(fallback ? GOLDIE_TEXTURE : GOLDIE_WAVE_TEXTURE).slice(1)}`}
        spritesheetData={fallback ? goldieSpritesheet : goldieWaveSpritesheet}
        poseFrame={fallback ? 0 : pose.frame}
        bodyScaleY={fallback ? 1 : pose.scaleY}
        onTextureError={textureError}
        x={0}
        y={0}
        orientation={90}
        isMoving={false}
        displaySize={displaySize}
        frameSize={GOLDIE_FRAME_SIZE}
        footBaseline={GOLDIE_FOOT_BASELINE}
        standingFrames={GOLDIE_STANDING}
        nameLabel={name}
        nameScale={0.9}
        interactive={false}
        onClick={() => undefined}
      />
    </Container>
  );
}
