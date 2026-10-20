import { useEffect, useState } from 'react';

// One expiry timer; no extra world subscription or polling loop for temporary bubbles.
export function useDisplayClock(expiresAt?: number) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    setNow(Date.now());
    if (!expiresAt || expiresAt <= Date.now()) return;
    const timer = setTimeout(() => setNow(Date.now()), expiresAt - Date.now() + 1);
    return () => clearTimeout(timer);
  }, [expiresAt]);
  return now;
}
