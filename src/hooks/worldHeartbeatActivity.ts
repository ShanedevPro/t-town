import { IDLE_WORLD_TIMEOUT } from '../../convex/constants';

export type WorldHeartbeatState = {
  hasWorld: boolean;
  hasParticipant: boolean;
  visibilityState: string;
  lastActivityAt: number;
  now: number;
};

/**
 * A browser may keep a visible tab open indefinitely without anyone using it.
 * Only recent, real input is allowed to keep the world engine alive.
 */
export function shouldSendWorldHeartbeat(state: WorldHeartbeatState) {
  return (
    state.hasWorld &&
    state.hasParticipant &&
    state.visibilityState === 'visible' &&
    state.now - state.lastActivityAt <= IDLE_WORLD_TIMEOUT
  );
}
