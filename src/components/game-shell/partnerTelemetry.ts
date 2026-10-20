import type { PartnerMetricEvent } from '../../../data/partnerMetrics';

const listeners = new Set<(event: PartnerMetricEvent) => void>();
export function reportPartnerEvent(event: PartnerMetricEvent) {
  for (const listener of listeners) listener(event);
}
export function subscribePartnerEvents(listener: (event: PartnerMetricEvent) => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

// Continuous viewability, not elapsed time since mount. A hidden frame resets the clock.
export class PartnerViewabilityGate {
  private since: number | undefined;
  private reported = false;
  sample(visible: boolean, now: number): boolean {
    if (!visible) {
      this.since = undefined;
      this.reported = false;
      return false;
    }
    if (this.reported) return false;
    this.since ??= now;
    if (now - this.since < 1000) return false;
    this.reported = true;
    return true;
  }
}

export function visibleAreaRatio(
  rect: { x: number; y: number; width: number; height: number },
  clip: { x: number; y: number; width: number; height: number },
) {
  const area = rect.width * rect.height;
  if (area <= 0) return 0;
  const width = Math.max(
    0,
    Math.min(rect.x + rect.width, clip.x + clip.width) - Math.max(rect.x, clip.x),
  );
  const height = Math.max(
    0,
    Math.min(rect.y + rect.height, clip.y + clip.height) - Math.max(rect.y, clip.y),
  );
  return (width * height) / area;
}
