import { useMutation } from 'convex/react';
import { useEffect, useRef, useState } from 'react';
import { api } from '../../convex/_generated/api';
import { Id } from '../../convex/_generated/dataModel';
import type { GameId } from '../../convex/aiTown/ids';
import type { CampusIdentityArgs } from '../../convex/campus/identity';
import { IDLE_WORLD_TIMEOUT, WORLD_HEARTBEAT_INTERVAL } from '../../convex/constants';
import { shouldSendWorldHeartbeat } from './worldHeartbeatActivity';

export function useWorldHeartbeat(
  worldId?: Id<'worlds'>,
  currentPlayerId?: GameId<'players'>,
  identityArgs: CampusIdentityArgs = {},
  isObserver = false,
) {
  const touchPresence = useMutation(api.world.touchPlayerPresence);
  const simulatedEmail = identityArgs.simulatedEmail;
  const tokenIdentifier = identityArgs.tokenIdentifier;
  const lastActivityAtRef = useRef(Date.now());
  const lastHeartbeatAtRef = useRef(0);
  const [hasRecentActivity, setHasRecentActivity] = useState(true);
  useEffect(() => {
    let activityTimer: number | undefined;
    const scheduleActivityExpiry = () => {
      window.clearTimeout(activityTimer);
      const remaining = lastActivityAtRef.current + IDLE_WORLD_TIMEOUT - Date.now();
      if (remaining < 0) {
        setHasRecentActivity(false);
      } else {
        activityTimer = window.setTimeout(() => setHasRecentActivity(false), remaining + 1);
      }
    };
    const sendHeartbeat = () => {
      const now = Date.now();
      if (!worldId) {
        return;
      }
      if (
        !shouldSendWorldHeartbeat({
          hasWorld: true,
          hasParticipant: Boolean(currentPlayerId) || isObserver,
          visibilityState: document.visibilityState,
          lastActivityAt: lastActivityAtRef.current,
          now,
        }) ||
        now - lastHeartbeatAtRef.current < WORLD_HEARTBEAT_INTERVAL
      ) {
        return;
      }
      lastHeartbeatAtRef.current = now;
      void touchPresence({
        worldId,
        ...(simulatedEmail ? { simulatedEmail } : {}),
        ...(tokenIdentifier ? { tokenIdentifier } : {}),
      }).catch(() => {
        // The authenticated UI surfaces session/world failures through its live queries.
      });
    };
    const markActivity = () => {
      lastActivityAtRef.current = Date.now();
      setHasRecentActivity(true);
      scheduleActivityExpiry();
      sendHeartbeat();
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        sendHeartbeat();
      }
    };
    sendHeartbeat();
    scheduleActivityExpiry();
    const id = window.setInterval(sendHeartbeat, WORLD_HEARTBEAT_INTERVAL);
    document.addEventListener('visibilitychange', onVisibilityChange);
    document.addEventListener('pointerdown', markActivity, { passive: true });
    document.addEventListener('keydown', markActivity);
    document.addEventListener('wheel', markActivity, { passive: true });
    return () => {
      window.clearInterval(id);
      window.clearTimeout(activityTimer);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      document.removeEventListener('pointerdown', markActivity);
      document.removeEventListener('keydown', markActivity);
      document.removeEventListener('wheel', markActivity);
    };
  }, [currentPlayerId, isObserver, simulatedEmail, tokenIdentifier, touchPresence, worldId]);
  return hasRecentActivity;
}
