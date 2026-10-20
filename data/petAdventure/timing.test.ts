import {
  petDepartureAvailability,
  petTiming,
  tripOffsets,
  tripProgress,
  tripStepAt,
  tripWindowEnd,
} from './timing';

test('normal trips are eight hours with six eighty-minute decision windows', () => {
  expect(petTiming({})).toMatchObject({ timingProfile: 'normal', durationMs: 28_800_000 });
  expect(petTiming({}).stepOffsetsMs).toEqual([
    0, 4_800_000, 9_600_000, 14_400_000, 19_200_000, 24_000_000,
  ]);
});

test.each([
  ['2026-09-27T19:59:59+08:00', false, '2026-09-27T20:00:00+08:00'],
  ['2026-09-27T20:00:00+08:00', true, '2026-09-28T20:00:00+08:00'],
  ['2026-09-27T23:59:59+08:00', true, '2026-09-28T20:00:00+08:00'],
  ['2026-09-28T00:00:00+08:00', false, '2026-09-28T20:00:00+08:00'],
])('departure window at %s is %s', (time, canDepart, next) => {
  expect(petDepartureAvailability(Date.parse(time), 'normal')).toMatchObject({
    canDepart,
    nextOpeningAt: Date.parse(next),
    testBypass: false,
  });
  expect(petDepartureAvailability(Date.parse(time), 'local-5m').canDepart).toBe(true);
});
test('fast mode requires both server guards', () => {
  for (const env of [
    {},
    { TTOWN_ENV: 'production', TTOWN_LOCAL_PET_QA: 'true' },
    { TTOWN_ENV: 'development' },
  ]) {
    expect(() => petTiming({ ...env, TTOWN_PET_TIMING_PROFILE: 'local-5m' })).toThrow();
  }
  expect(
    petTiming({
      TTOWN_ENV: 'development',
      TTOWN_LOCAL_PET_QA: 'true',
      TTOWN_PET_TIMING_PROFILE: 'local-5m',
    }).durationMs,
  ).toBe(300_000);
});
test('snapshot controls windows, progress, resume, and deadline without changing legacy trips', () => {
  const fast = {
    startedAt: 1000,
    dueAt: 301000,
    stepOffsetsMs: [0, 50000, 100000, 150000, 200000, 250000],
  };
  expect(tripWindowEnd(fast, 0)).toBe(51000);
  expect(tripWindowEnd(fast, 5)).toBe(301000);
  expect(tripProgress(fast, 151000)).toBe(0.5);
  expect(tripStepAt(fast, 51000)).toBe(1);
  expect(tripStepAt(fast, 1000)).toBe(0);
  expect(tripProgress(fast, 500000)).toBe(1);
  expect(tripOffsets({ startedAt: 1000, dueAt: 43_201_000 })[1]).toBe(7_200_000);
});
