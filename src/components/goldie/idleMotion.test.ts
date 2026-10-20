import { advanceGoldieClock, createGoldieClock, goldiePose } from './idleMotion';

test('world pause, missing clock, stale clock and resume never catch up', () => {
  const clock = createGoldieClock();
  expect(advanceGoldieClock(clock, 1000, true)).toBe(0);
  expect(advanceGoldieClock(clock, 1100, true)).toBe(100);
  expect(advanceGoldieClock(clock, 1200, false)).toBe(100);
  expect(advanceGoldieClock(clock, 9000, true)).toBe(100);
  expect(advanceGoldieClock(clock, 9100, true)).toBe(200);
  expect(advanceGoldieClock(clock, 9100, true)).toBe(200);
  expect(advanceGoldieClock(clock, undefined, true)).toBe(200);
  expect(advanceGoldieClock(clock, 10000, true)).toBe(200);
  expect(advanceGoldieClock(clock, 9000, true)).toBe(200);
  expect(advanceGoldieClock(clock, 20000, true)).toBe(200);
});

test('wave includes anticipation, two waves and exact rest; breathing is restrained', () => {
  expect(Array.from({ length: 8 }, (_, i) => goldiePose(3000 + i * 250).frame)).toEqual([
    1, 2, 3, 4, 3, 4, 2, 5,
  ]);
  expect(goldiePose(5000).frame).toBe(0);
  expect(goldiePose(15000)).toEqual(goldiePose(3000));
  expect(goldiePose(700).scaleY).toBeCloseTo(1.035);
  expect(goldiePose(2100).scaleY).toBeCloseTo(0.965);
});
