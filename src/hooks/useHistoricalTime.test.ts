import { STEP_INTERVAL } from '../../convex/constants';
import { HistoricalTimeManager } from './useHistoricalTime';

describe('HistoricalTimeManager snapshot buffering', () => {
  test('replays a complete persisted world interval without skipping its beginning', () => {
    const manager = new HistoricalTimeManager();
    const startTs = 10_000;
    manager.receive({
      lastStepTs: startTs,
      currentTime: startTs + STEP_INTERVAL,
    });

    expect(manager.historicalServerTime(100_000)).toBe(startTs);
    expect(manager.historicalServerTime(100_500)).toBe(startTs + 500);
  });

  test('uses the two-second production persistence interval', () => {
    expect(STEP_INTERVAL).toBe(2_000);
  });
});
