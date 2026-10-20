import { PET_TRIP_DURATION_MS, PET_TRIP_STEP_OFFSETS_MS } from './game';

export type PetTimingProfile = 'normal' | 'local-5m';
type TripClock = {
  startedAt: number;
  dueAt: number;
  stepOffsetsMs?: readonly number[];
  timingProfile?: PetTimingProfile;
};

/** Only the guarded loopback launcher may enable accelerated trips. */
export function petTiming(env: Record<string, string | undefined> = process.env) {
  const fast = env.TTOWN_PET_TIMING_PROFILE === 'local-5m';
  if (fast && (env.TTOWN_ENV !== 'development' || env.TTOWN_LOCAL_PET_QA !== 'true')) {
    throw new Error('Accelerated pet trips require the isolated local QA launcher.');
  }
  return fast
    ? {
        timingProfile: 'local-5m' as const,
        durationMs: 300_000,
        stepOffsetsMs: [0, 50_000, 100_000, 150_000, 200_000, 250_000],
      }
    : {
        timingProfile: 'normal' as const,
        durationMs: PET_TRIP_DURATION_MS,
        stepOffsetsMs: [...PET_TRIP_STEP_OFFSETS_MS],
      };
}

// Old trips retain their original twelve-hour schedule, even after a config change.
export const LEGACY_TRIP_STEP_OFFSETS_MS = [0, 2, 4, 6, 8, 10].map((hours) => hours * 3600_000);
export const tripOffsets = (trip: TripClock) => trip.stepOffsetsMs ?? LEGACY_TRIP_STEP_OFFSETS_MS;

/** UTC+8, independent of the browser/server host timezone. */
export function petDepartureAvailability(now: number, profile: PetTimingProfile) {
  const day = 86_400_000;
  const localDayStart = Math.floor((now + 8 * 3600_000) / day) * day - 8 * 3600_000;
  const opensAt = localDayStart + 20 * 3600_000;
  const closesAt = localDayStart + day;
  const canDepart = profile === 'local-5m' || now >= opensAt;
  return {
    canDepart,
    nextOpeningAt: now < opensAt ? opensAt : opensAt + day,
    closesAt,
    testBypass: profile === 'local-5m',
  };
}
export const tripWindowEnd = (trip: TripClock, step: number) =>
  Math.min(
    trip.dueAt,
    trip.startedAt + (tripOffsets(trip)[step + 1] ?? trip.dueAt - trip.startedAt),
  );
export function tripStepAt(trip: TripClock, now: number) {
  return tripOffsets(trip).reduce(
    (step, offset, index) => (now >= trip.startedAt + offset ? index : step),
    -1,
  );
}
export const tripProgress = (trip: TripClock, now: number) =>
  Math.max(0, Math.min(1, (now - trip.startedAt) / Math.max(1, trip.dueAt - trip.startedAt)));
