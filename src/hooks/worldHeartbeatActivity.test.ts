import { IDLE_WORLD_TIMEOUT } from '../../convex/constants';
import { shouldSendWorldHeartbeat } from './worldHeartbeatActivity';

const activeState = {
  hasWorld: true,
  hasParticipant: true,
  visibilityState: 'visible',
  lastActivityAt: 1_000,
  now: 1_000,
};

describe('world heartbeat activity gate', () => {
  test('allows an active visible player to keep the world running', () => {
    expect(shouldSendWorldHeartbeat(activeState)).toBe(true);
  });

  test('does not heartbeat from hidden pages', () => {
    expect(
      shouldSendWorldHeartbeat({
        ...activeState,
        visibilityState: 'hidden',
      }),
    ).toBe(false);
  });

  test('does not let an untouched visible page keep the world alive forever', () => {
    expect(
      shouldSendWorldHeartbeat({
        ...activeState,
        now: activeState.lastActivityAt + IDLE_WORLD_TIMEOUT + 1,
      }),
    ).toBe(false);
  });

  test('allows a newly reactivated player to resume heartbeats', () => {
    const now = activeState.lastActivityAt + IDLE_WORLD_TIMEOUT + 10_000;
    expect(
      shouldSendWorldHeartbeat({
        ...activeState,
        lastActivityAt: now,
        now,
      }),
    ).toBe(true);
  });

  test('requires both a world and an eligible player or observer', () => {
    expect(shouldSendWorldHeartbeat({ ...activeState, hasWorld: false })).toBe(false);
    expect(shouldSendWorldHeartbeat({ ...activeState, hasParticipant: false })).toBe(false);
  });
});
