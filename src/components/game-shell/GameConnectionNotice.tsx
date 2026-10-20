import { useEffect, useState } from 'react';
import { useConvexConnectionState } from 'convex/react';
import { useTranslation } from 'react-i18next';

/** Cached scenery must not make a disconnected game look fully connected. */
export function GameConnectionNotice() {
  const connection = useConvexConnectionState();
  const { i18n } = useTranslation();
  const [offline, setOffline] = useState(() => !navigator.onLine);
  const [interrupted, setInterrupted] = useState(false);
  useEffect(() => {
    const update = () => setOffline(!navigator.onLine);
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => {
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
    };
  }, []);
  useEffect(() => {
    if (connection.isWebSocketConnected || !connection.hasEverConnected) {
      setInterrupted(false);
      return;
    }
    const timer = window.setTimeout(() => setInterrupted(true), 1500);
    return () => window.clearTimeout(timer);
  }, [connection.isWebSocketConnected, connection.hasEverConnected]);
  if (!offline && !interrupted) return null;
  const zh = i18n.language.startsWith('zh');
  return (
    <div
      role="status"
      aria-live="polite"
      data-testid="webgame-connection-notice"
      className="pointer-events-none fixed left-1/2 top-2 z-[70] w-[calc(100%-32px)] max-w-lg -translate-x-1/2 border-[3px] border-[#24140d] bg-[#fff0bd] px-3 py-2 text-center text-sm font-bold text-[#24140d] shadow-md"
    >
      {offline
        ? zh
          ? '网络已断开。恢复连接后才能同步更改。'
          : 'You are offline. Reconnect to sync changes.'
        : zh
          ? '连接中断，正在重新连接。更改可能仍在等待同步。'
          : 'Connection lost. Reconnecting… Changes may be waiting to sync.'}
    </div>
  );
}
