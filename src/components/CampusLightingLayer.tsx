import { Container, Graphics, Sprite } from '@pixi/react';
import * as PIXI from 'pixi.js';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { STREETLIGHT_ASSETS, type StreetlightPlacement } from './game-shell/streetlights';

type LightTextures = { lamps: Record<string, PIXI.Texture>; ground: PIXI.Texture };

/** Replace only the actual glass; all original metal and scenery stay untouched. */
function LitLantern({
  lamp,
  texture,
  tileDim,
}: {
  lamp: StreetlightPlacement;
  texture: PIXI.Texture;
  tileDim: number;
}) {
  const sprite = useRef<PIXI.Sprite>(null);
  const mask = useRef<PIXI.Graphics>(null);
  const drawMask = useCallback(
    (graphics: PIXI.Graphics) => {
      graphics.clear().beginFill(0xffffff);
      for (const pane of lamp.lit.glass) graphics.drawPolygon([...pane]);
      graphics.endFill();
    },
    [lamp],
  );
  useLayoutEffect(() => {
    const image = sprite.current;
    if (image) image.mask = mask.current;
    return () => {
      if (image && !image.destroyed) image.mask = null;
    };
  }, []);
  return (
    <Container
      x={lamp.lit.origin.x * tileDim}
      y={lamp.lit.origin.y * tileDim}
      scale={tileDim / 32}
      eventMode="none"
    >
      <Graphics ref={mask} draw={drawMask} eventMode="none" />
      <Sprite
        ref={sprite}
        texture={texture}
        x={lamp.lit.offsetX}
        width={96}
        height={96}
        blendMode={PIXI.BLEND_MODES.NORMAL}
        eventMode="none"
      />
    </Container>
  );
}

/** Decorative sprites in map coordinates. They cannot intercept map input. */
export function CampusLightingLayer({
  placements,
  tileDim,
  intensity,
}: {
  placements: readonly StreetlightPlacement[];
  tileDim: number;
  intensity: number;
}) {
  const container = useRef<PIXI.Container>(null);
  const [textures, setTextures] = useState<LightTextures | null>(null);
  const target = Number.isFinite(intensity) ? Math.max(0, Math.min(1, intensity)) : 0;
  const needsTextures = placements.length > 0 && target > 0 && !textures;

  useEffect(() => {
    if (!needsTextures) return;
    let cancelled = false;
    void Promise.all([
      PIXI.Assets.load<PIXI.Texture>(STREETLIGHT_ASSETS.ground),
      ...placements.map((lamp) => PIXI.Assets.load<PIXI.Texture>(lamp.lit.asset)),
    ])
      .then(([ground, ...litLamps]) => {
        if (!cancelled)
          setTextures({
            ground,
            lamps: Object.fromEntries(placements.map((lamp, index) => [lamp.id, litLamps[index]])),
          });
      })
      .catch(() => {
        // Optional artwork failing must not interrupt the map or movement.
      });
    return () => {
      cancelled = true;
    };
  }, [needsTextures, placements]);

  useEffect(() => {
    const layer = container.current;
    if (!layer || !textures) return;
    const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reducedMotion || document.hidden || layer.alpha === target) {
      layer.alpha = target;
      return;
    }
    const from = layer.alpha;
    const started = performance.now();
    let frame = 0;
    const animate = (now: number) => {
      const progress = Math.min(1, (now - started) / 2000);
      layer.alpha = from + (target - from) * progress;
      if (progress < 1) frame = requestAnimationFrame(animate);
    };
    frame = requestAnimationFrame(animate);
    return () => cancelAnimationFrame(frame);
  }, [target, textures]);

  if (placements.length === 0) return null;
  const scale = tileDim / 32;
  return (
    <Container ref={container} name="campus-streetlights" alpha={0} eventMode="none">
      {textures &&
        placements.map((lamp) => (
          <Container key={lamp.id} name={lamp.id} eventMode="none">
            <Sprite
              texture={textures.ground}
              x={lamp.ground.x * tileDim}
              y={lamp.ground.y * tileDim}
              width={96 * scale}
              height={54 * scale}
              anchor={0.5}
              alpha={0.12}
              blendMode={PIXI.BLEND_MODES.SCREEN}
              eventMode="none"
            />
            <LitLantern lamp={lamp} texture={textures.lamps[lamp.id]} tileDim={tileDim} />
          </Container>
        ))}
    </Container>
  );
}
