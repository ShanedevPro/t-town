import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ATMOSPHERE_VISUALS,
  MAP_ATMOSPHERE_STORAGE_KEY,
  getCampusClock,
  resolveAtmosphereMode,
  resolveAtmospherePhase,
  resolveMapAtmosphereFeature,
  resolveStreetlightIntensity,
  type AtmosphereMode,
} from './atmosphere';

function readStoredMode(): AtmosphereMode {
  if (typeof window === 'undefined') return 'auto';

  try {
    return resolveAtmosphereMode(window.localStorage.getItem(MAP_ATMOSPHERE_STORAGE_KEY));
  } catch {
    return 'auto';
  }
}

export function useCampusAtmosphere(featureValue: unknown) {
  const enabled = resolveMapAtmosphereFeature(featureValue);
  const [mode, setModeState] = useState<AtmosphereMode>(readStoredMode);
  const [timestamp, setTimestamp] = useState(() => Date.now());

  useEffect(() => {
    let timeoutId: number | undefined;
    const updateClock = () => {
      window.clearTimeout(timeoutId);
      const now = Date.now();
      setTimestamp(now);
      timeoutId = window.setTimeout(updateClock, 60_000 - (now % 60_000));
    };
    const onVisibility = () => {
      if (!document.hidden) updateClock();
    };
    updateClock();
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('focus', updateClock);
    return () => {
      window.clearTimeout(timeoutId);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('focus', updateClock);
    };
  }, []);

  const setMode = useCallback((nextMode: AtmosphereMode) => {
    const normalized = resolveAtmosphereMode(nextMode);
    setModeState(normalized);
    setTimestamp(Date.now());
    try {
      window.localStorage.setItem(MAP_ATMOSPHERE_STORAGE_KEY, normalized);
    } catch {
      // Storage can be unavailable in privacy modes; the in-memory setting still works.
    }
  }, []);

  return useMemo(() => {
    const phase = resolveAtmospherePhase(mode, timestamp);
    return {
      enabled,
      mode,
      setMode,
      phase,
      clock: getCampusClock(timestamp),
      visual: ATMOSPHERE_VISUALS[phase],
      streetlightIntensity: enabled ? resolveStreetlightIntensity(mode, timestamp) : 0,
    };
  }, [enabled, mode, setMode, timestamp]);
}
