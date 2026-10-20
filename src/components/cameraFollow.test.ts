import { jest } from '@jest/globals';
import type { Container, Ticker } from 'pixi.js';
import type { Viewport } from 'pixi-viewport';
import { cameraFollowCenter, CameraFollowControl, installCameraFollow } from './cameraFollow';

const screen = { width: 1000, height: 800, scale: 2 };
test('central 20% zone is stationary; outside movement preserves the inner boundary', () => {
  expect(cameraFollowCenter({ x: 0, y: 0 }, { x: 50, y: -40 }, screen, 16)).toEqual({ x: 0, y: 0 });
  expect(cameraFollowCenter({ x: 0, y: 0 }, { x: 150, y: -140 }, screen, 16, true)).toEqual({
    x: 100,
    y: -100,
  });
});
test('30, 60 and 120 Hz converge equally for the same elapsed time', () => {
  const positions = [30, 60, 120].map((fps) => {
    let center = { x: 0, y: 0 };
    for (let frame = 0; frame < fps; frame++)
      center = cameraFollowCenter(center, { x: 250, y: -240 }, screen, 1000 / fps);
    return center;
  });
  for (const position of positions) {
    expect(position.x).toBeCloseTo(200 * (1 - Math.exp(-1000 / 120)), 9);
    expect(position.y).toBeCloseTo(-200 * (1 - Math.exp(-1000 / 120)), 9);
  }
});
test('moving target lag stays comparable across frame rates', () => {
  const final = [30, 60, 120].map((fps) => {
    let center = { x: 0, y: 0 };
    for (let frame = 1; frame <= fps * 2; frame++)
      center = cameraFollowCenter(center, { x: (60 * frame) / fps, y: 0 }, screen, 1000 / fps);
    return center.x;
  });
  expect(Math.max(...final) - Math.min(...final)).toBeLessThan(1);
});
test('pause, blocked input and hidden-tab gaps reset elapsed time without catch-up jumps', () => {
  const control = new CameraFollowControl();
  expect(control.elapsed(100, false)).toBe(0);
  expect(control.elapsed(116, false)).toBe(16);
  control.pause();
  expect(control.elapsed(132, false)).toBe(0);
  control.resume();
  expect(control.elapsed(148, false)).toBe(0);
  expect(control.elapsed(164, false)).toBe(16);
  expect(control.elapsed(180, true)).toBe(0);
  expect(control.elapsed(5000, false)).toBe(0);
  expect(control.elapsed(5016, false)).toBe(16);
  expect(control.elapsed(9000, false)).toBe(0);
  expect(control.elapsed(9016, false)).toBe(16);
});
test('follow samples rendered pose after plugins, clamps before render, and cleans every listener', () => {
  const events = new Map<string, () => void>();
  const clamp = jest.fn();
  const view = {
    center: { x: 0, y: 0 },
    screenWidth: 1000,
    screenHeight: 800,
    scale: { x: 2 },
    moveCenter: jest.fn((x: number, y: number) => {
      view.center = { x, y };
    }),
    plugins: { get: () => ({ update: clamp }) },
    on: (event: string, fn: () => void) => {
      events.set(event, fn);
    },
    off: (event: string) => {
      events.delete(event);
    },
  };
  let callback: (() => void) | undefined;
  let priority: number | undefined;
  const ticker = {
    lastTime: 100,
    add: (fn: () => void, _context: unknown, order: number) => {
      callback = fn;
      priority = order;
    },
    remove: (fn: () => void) => {
      expect(fn).toBe(callback);
      callback = undefined;
    },
  };
  const pose = { position: { x: 200, y: 200 } };
  const control = new CameraFollowControl();
  const dispose = installCameraFollow({
    viewport: view as unknown as Viewport,
    ticker: ticker as unknown as Ticker,
    control,
    target: () => pose as Container,
    blocked: () => false,
    reducedMotion: () => false,
  });
  expect(priority).toBeGreaterThan(-25);
  expect(priority).toBeLessThan(0);
  callback!();
  ticker.lastTime += 16;
  callback!();
  expect(view.center.x).toBeGreaterThan(0);
  expect(clamp).toHaveBeenCalledTimes(1);
  for (const event of ['drag-start', 'pinch-start', 'wheel-start', 'wheel-scroll']) {
    control.resume();
    events.get(event)!();
    expect(control.paused).toBe(true);
  }
  dispose();
  expect(callback).toBeUndefined();
  expect(events.size).toBe(0);
});
