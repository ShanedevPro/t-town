export type WorldJoinAttempt = {
  key: string;
  promise: Promise<void>;
};

export function getOrCreateWorldJoinAttempt(
  current: WorldJoinAttempt | null,
  key: string,
  start: () => Promise<void>,
) {
  if (current?.key === key) {
    return { attempt: current, started: false } as const;
  }
  return {
    attempt: { key, promise: start() },
    started: true,
  } as const;
}
