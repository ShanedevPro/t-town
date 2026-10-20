import { Container, Graphics, Sprite, useTick } from '@pixi/react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as PIXI from 'pixi.js';
import { TOWN_TODAY_PAVILION } from '../../data/townTodayPavilion';
import { usePointerTap } from './pointerTap';

export function TownTodayPavilion({
  texture,
  tileDim,
  onOpen,
}: {
  texture: PIXI.Texture | null;
  tileDim: number;
  onOpen: () => void;
}) {
  const marker = useRef<PIXI.Container>(null);
  const sparkle = useRef<PIXI.Graphics>(null);
  const elapsed = useRef(0);
  const [reducedMotion, setReducedMotion] = useState(false);
  const tap = usePointerTap();
  useEffect(() => {
    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setReducedMotion(query.matches);
    update();
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);
  useTick((delta) => {
    elapsed.current += delta / 60;
    if (marker.current)
      marker.current.y =
        -tileDim * 4.15 + (reducedMotion ? 0 : Math.sin(elapsed.current * 1.6) * 2);
    if (sparkle.current)
      sparkle.current.alpha = reducedMotion ? 0.75 : 0.6 + Math.sin(elapsed.current * 2) * 0.2;
  });
  const hitArea = useMemo(() => new PIXI.Rectangle(-58, -156, 116, 184), []);
  const drawSparkles = useCallback((g: PIXI.Graphics) => {
    g.clear().beginFill(0xffe4a0);
    for (const [x, y, r] of [
      [23, -6, 3],
      [-23, 4, 2],
      [13, -23, 2],
    ]) {
      g.drawRect(x - r, y - 1, r * 2 + 1, 2);
      g.drawRect(x - 1, y - r, 2, r * 2 + 1);
    }
    g.endFill();
  }, []);
  const drawLight = useCallback((g: PIXI.Graphics) => {
    g.clear().beginFill(0xffd27b, 0.08).drawEllipse(0, 8, 22, 9).endFill();
    g.beginFill(0xffe4a0, 0.1).drawEllipse(0, 8, 14, 5).endFill();
  }, []);
  return (
    <Container
      name="town-today-pavilion"
      x={TOWN_TODAY_PAVILION.anchor.x * tileDim}
      y={TOWN_TODAY_PAVILION.anchor.y * tileDim}
      zIndex={TOWN_TODAY_PAVILION.anchor.y * tileDim + 32}
      eventMode="static"
      cursor="pointer"
      hitArea={hitArea}
      pointerdown={tap.down}
      pointermove={tap.move}
      pointerup={(event: PIXI.FederatedPointerEvent) => {
        if (tap.up(event)) onOpen();
      }}
      pointerupoutside={tap.cancel}
      pointercancel={tap.cancel}
    >
      <Graphics draw={drawLight} eventMode="none" />
      <Container ref={marker} name="town-today-newspaper" y={-tileDim * 4.15} eventMode="none">
        {texture && (
          <Sprite texture={texture} width={34} height={27} anchor={0.5} eventMode="none" />
        )}
        <Graphics ref={sparkle} draw={drawSparkles} eventMode="none" />
      </Container>
    </Container>
  );
}
