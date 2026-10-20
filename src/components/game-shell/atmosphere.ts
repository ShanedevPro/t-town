export type AtmosphereMode = 'auto' | 'day' | 'night';

export type AtmospherePhase = 'day' | 'night';

export const CAMPUS_TIMEZONE_OFFSET_MINUTES = 8 * 60;
export const MAP_ATMOSPHERE_STORAGE_KEY = 'ttown:map-atmosphere:v1';

// Campus time is UTC+8. Artwork switches directly, independently of council jobs.
const PHASE_BOUNDARIES = { day: 8 * 60, night: 20 * 60 } as const;

export type CampusClock = {
  hours: number;
  minutes: number;
  minuteOfDay: number;
  label: string;
};

export type AtmosphereVisual = {
  brightness: number;
  saturation: number;
  contrast: number;
  overlay: string;
};

export const ATMOSPHERE_VISUALS: Record<AtmospherePhase, AtmosphereVisual> = {
  day: {
    brightness: 1.11,
    saturation: 1.07,
    contrast: 1.01,
    overlay: 'rgba(220, 246, 255, 0.025)',
  },
  night: {
    brightness: 0.97,
    saturation: 0.98,
    contrast: 1.01,
    overlay: 'rgba(37, 84, 151, 0.03)',
  },
};

export function resolveMapAtmosphereFeature(value: unknown): boolean {
  return value === 'true';
}

export function resolveAtmosphereMode(value: unknown): AtmosphereMode {
  return value === 'day' || value === 'night' ? value : 'auto';
}

export function getCampusClock(timestamp = Date.now()): CampusClock {
  const campusTime = new Date(timestamp + CAMPUS_TIMEZONE_OFFSET_MINUTES * 60_000);
  const hours = campusTime.getUTCHours();
  const minutes = campusTime.getUTCMinutes();

  return {
    hours,
    minutes,
    minuteOfDay: hours * 60 + minutes,
    label: `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`,
  };
}

export function getAtmospherePhase(timestamp = Date.now()): AtmospherePhase {
  return getAtmospherePhaseForMinute(getCampusClock(timestamp).minuteOfDay);
}

export function getAtmospherePhaseForMinute(minuteOfDay: number): AtmospherePhase {
  if (!Number.isFinite(minuteOfDay)) return 'day';
  const minute = ((Math.trunc(minuteOfDay) % 1440) + 1440) % 1440;
  return minute >= PHASE_BOUNDARIES.day && minute < PHASE_BOUNDARIES.night ? 'day' : 'night';
}

export function resolveAtmospherePhase(
  mode: AtmosphereMode,
  timestamp = Date.now(),
): AtmospherePhase {
  if (mode === 'day') return 'day';
  if (mode === 'night') return 'night';
  return getAtmospherePhase(timestamp);
}

/** One lighting value shared by every lamp; no per-lamp timers or saved state. */
export function getStreetlightIntensityForMinute(minuteOfDay: number): number {
  return getAtmospherePhaseForMinute(minuteOfDay) === 'night' ? 1 : 0;
}

export function resolveStreetlightIntensity(mode: AtmosphereMode, timestamp = Date.now()): number {
  if (mode === 'day') return 0;
  if (mode === 'night') return 1;
  return getStreetlightIntensityForMinute(getCampusClock(timestamp).minuteOfDay);
}

export function getAtmosphereIcon(phase: AtmospherePhase): 'sun' | 'moon' {
  return phase === 'night' ? 'moon' : 'sun';
}
