import { IDLE_WORLD_TIMEOUT, WORLD_IDLE_SWEEP_INTERVAL } from '../constants';

export function shouldStopInactiveWorld(
  worldStatus: {
    status: string;
    lastViewed: number;
    isDefault?: boolean;
    universityId?: string;
  },
  now: number,
  latestPresenceAt?: number,
) {
  const lastActivityAt = Math.max(worldStatus.lastViewed, latestPresenceAt ?? 0);
  return worldStatus.status === 'running' && lastActivityAt <= now - IDLE_WORLD_TIMEOUT;
}

export function latestIdleStopDelay() {
  return IDLE_WORLD_TIMEOUT + WORLD_IDLE_SWEEP_INTERVAL;
}
