export type GoldiePose = { frame: number; scaleY: number };
export type GoldieClock = { elapsed: number; previous?: number; active: boolean };
export const createGoldieClock = (): GoldieClock => ({ elapsed: 0, active: false });

/** Advance only with the world's interpolated clock. No catch-up after a pause. */
export function advanceGoldieClock(clock: GoldieClock, time: number | undefined, active: boolean) {
  const valid = time !== undefined && Number.isFinite(time);
  const delta = valid && clock.previous !== undefined ? time - clock.previous : 0;
  if (active && clock.active && valid && delta > 0 && delta <= 250) clock.elapsed += delta;
  clock.previous = valid ? time : undefined;
  clock.active = active && valid;
  return clock.elapsed;
}

/** First greeting after 3s, then every 12s. Feet remain anchored by Character. */
export function goldiePose(elapsed: number): GoldiePose {
  const phase = (elapsed + 7000) % 12000;
  if (phase < 10000) {
    return { frame: 0, scaleY: 1 + 0.035 * Math.sin((elapsed * Math.PI * 2) / 2800) };
  }
  const wave = phase - 10000;
  const frames = [1, 2, 3, 4, 3, 4, 2, 5];
  return { frame: frames[Math.min(7, Math.floor(wave / 250))], scaleY: 1 };
}
