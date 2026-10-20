import { UPDATE_PRIORITY, type Container, type Ticker } from 'pixi.js';
import type { Viewport } from 'pixi-viewport';

export const CAMERA_DEAD_ZONE = 0.2;
export const CAMERA_SMOOTHING_MS = 120;
type Point = { x: number; y: number };

/** Minimum camera displacement that puts the displayed character in the central zone. */
export function cameraFollowCenter(
  center: Point,
  target: Point,
  screen: { width: number; height: number; scale: number },
  elapsedMs: number,
  reducedMotion = false,
): Point {
  if (screen.scale <= 0 || elapsedMs <= 0) return center;
  const alpha = reducedMotion ? 1 : -Math.expm1(-elapsedMs / CAMERA_SMOOTHING_MS);
  const outside = (offset: number, size: number) =>
    Math.sign(offset) *
    Math.max(0, Math.abs(offset) - (size * CAMERA_DEAD_ZONE) / (2 * screen.scale));
  return {
    x: center.x + outside(target.x - center.x, screen.width) * alpha,
    y: center.y + outside(target.y - center.y, screen.height) * alpha,
  };
}

export class CameraFollowControl {
  paused = false;
  private previousTime: number | undefined;
  pause = () => {
    this.paused = true;
    this.previousTime = undefined;
  };
  resume = () => {
    this.paused = false;
    this.previousTime = undefined;
  };
  elapsed(now: number, blocked: boolean): number {
    const previous = this.previousTime;
    this.previousTime = !blocked && !this.paused ? now : undefined;
    // A hidden/reconnected tab must not use its wall-clock gap as one animation frame.
    if (blocked || this.paused || previous === undefined || now - previous > 250) return 0;
    return Math.max(0, now - previous);
  }
}

/** Viewport plugins run at NORMAL; follow runs after them and before Pixi's LOW render. */
export function installCameraFollow({
  viewport,
  ticker,
  control,
  target,
  blocked,
  reducedMotion,
}: {
  viewport: Viewport;
  ticker: Ticker;
  control: CameraFollowControl;
  target: () => Container | null;
  blocked: () => boolean;
  reducedMotion: () => boolean;
}): () => void {
  const tick = () => {
    const character = target();
    const elapsed = control.elapsed(ticker.lastTime, blocked() || !character);
    if (!character || !elapsed) return;
    const center = viewport.center;
    const next = cameraFollowCenter(
      center,
      character.position,
      {
        width: viewport.screenWidth,
        height: viewport.screenHeight,
        scale: viewport.scale.x,
      },
      elapsed,
      reducedMotion(),
    );
    if (Math.abs(next.x - center.x) + Math.abs(next.y - center.y) < 0.001) return;
    viewport.moveCenter(next.x, next.y);
    // Clamp after our displacement, in the same rendered frame.
    viewport.plugins.get('clamp')?.update();
  };
  viewport.on('drag-start', control.pause);
  viewport.on('pinch-start', control.pause);
  viewport.on('wheel-start', control.pause);
  viewport.on('wheel-scroll', control.pause);
  ticker.add(tick, undefined, UPDATE_PRIORITY.LOW + 1);
  return () => {
    ticker.remove(tick);
    viewport.off('drag-start', control.pause);
    viewport.off('pinch-start', control.pause);
    viewport.off('wheel-start', control.pause);
    viewport.off('wheel-scroll', control.pause);
  };
}
