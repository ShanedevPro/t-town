export function getSponsorMinuteBucket(timestamp = Date.now()) {
  return Math.floor(timestamp / 60_000);
}

export function startSponsorMinuteTicker(
  onBucket: (bucket: number) => void,
  now: () => number = Date.now,
) {
  let timeoutId: ReturnType<typeof setTimeout> | undefined;
  const isVisible = () => typeof document === 'undefined' || document.visibilityState !== 'hidden';
  const schedule = () => {
    if (isVisible()) timeoutId = setTimeout(update, 60_000 - (now() % 60_000));
  };
  const update = () => {
    clearTimeout(timeoutId);
    if (isVisible()) onBucket(getSponsorMinuteBucket(now()));
    schedule();
  };
  const onVisibility = () => {
    clearTimeout(timeoutId);
    if (isVisible()) update();
  };
  schedule();
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', onVisibility);
  }

  return () => {
    clearTimeout(timeoutId);
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', onVisibility);
    }
  };
}
