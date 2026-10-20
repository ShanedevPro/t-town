import { jest } from '@jest/globals';
import { getOrCreateWorldJoinAttempt } from './worldJoinAttempt';

describe('world join attempt deduplication', () => {
  test('reuses one in-flight request across StrictMode effect replays', () => {
    const start = jest.fn(async () => undefined);
    const first = getOrCreateWorldJoinAttempt(null, 'world:profile:0', start);
    const replay = getOrCreateWorldJoinAttempt(
      first.attempt,
      'world:profile:0',
      start,
    );

    expect(first.started).toBe(true);
    expect(replay.started).toBe(false);
    expect(replay.attempt.promise).toBe(first.attempt.promise);
    expect(start).toHaveBeenCalledTimes(1);
  });

  test('starts a new request only after an explicit attempt key changes', () => {
    const start = jest.fn(async () => undefined);
    const first = getOrCreateWorldJoinAttempt(null, 'world:profile:0', start);
    const retry = getOrCreateWorldJoinAttempt(
      first.attempt,
      'world:profile:1',
      start,
    );

    expect(retry.started).toBe(true);
    expect(start).toHaveBeenCalledTimes(2);
  });
});
