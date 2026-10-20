import { IDLE_WORLD_TIMEOUT } from '../constants';
import { latestIdleStopDelay, shouldStopInactiveWorld } from './worldIdle';
import { PKU_UNIVERSITY_ID, THU_UNIVERSITY_ID } from '../campus/config';

describe('idle world stopping policy', () => {
  const now = 10 * 60 * 1000;

  test('stops stale formal default campus worlds', () => {
    for (const universityId of [THU_UNIVERSITY_ID, PKU_UNIVERSITY_ID]) {
      expect(
        shouldStopInactiveWorld(
          {
            status: 'running',
            lastViewed: 0,
            isDefault: true,
            universityId,
          },
          now,
        ),
      ).toBe(true);
    }
  });

  test('stops a running world as soon as its five-minute activity window expires', () => {
    expect(
      shouldStopInactiveWorld({ status: 'running', lastViewed: now - IDLE_WORLD_TIMEOUT }, now),
    ).toBe(true);
  });

  test('keeps recently viewed and already inactive worlds unchanged', () => {
    expect(
      shouldStopInactiveWorld({ status: 'running', lastViewed: now - IDLE_WORLD_TIMEOUT + 1 }, now),
    ).toBe(false);
    expect(
      shouldStopInactiveWorld(
        { status: 'inactive', lastViewed: now - IDLE_WORLD_TIMEOUT - 1 },
        now,
      ),
    ).toBe(false);
  });

  test('keeps a world running when personal presence is recent', () => {
    expect(
      shouldStopInactiveWorld(
        { status: 'running', lastViewed: now - IDLE_WORLD_TIMEOUT - 1 },
        now,
        now - IDLE_WORLD_TIMEOUT + 1,
      ),
    ).toBe(false);
  });

  test('stale personal presence does not prevent idle shutdown', () => {
    expect(
      shouldStopInactiveWorld(
        { status: 'running', lastViewed: now - IDLE_WORLD_TIMEOUT },
        now,
        now - IDLE_WORLD_TIMEOUT,
      ),
    ).toBe(true);
  });

  test('the one-minute sweep bounds idle shutdown to about six minutes', () => {
    expect(latestIdleStopDelay()).toBe(6 * 60 * 1000);
  });
});
