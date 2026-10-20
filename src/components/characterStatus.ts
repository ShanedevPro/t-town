import { useCallback, useEffect, useRef, useSyncExternalStore } from 'react';

export type PrivateNpcStatus = 'thinking' | 'speaking';
const statuses = new Map<string, { status: PrivateNpcStatus; owner: symbol }>();
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((listener) => listener());
const keyFor = (worldId: string, playerId: string) => `${worldId}:${playerId}`;
export const getPrivateNpcStatus = (worldId: string, playerId: string) =>
  statuses.get(keyFor(worldId, playerId))?.status;

export function usePrivateNpcStatus(worldId: string, playerId: string) {
  const subscribe = useCallback((listener: () => void) => {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, []);
  return useSyncExternalStore(subscribe, () => getPrivateNpcStatus(worldId, playerId));
}

// This store is local to the participant's browser. No private chat state is broadcast.
export function usePrivateReplyIndicator(
  worldId: string,
  playerId: string | undefined,
  active: boolean,
) {
  const owner = useRef(Symbol('private reply'));
  const pending = useRef(new Set<string>());
  const completed = useRef(new Set<string>());
  const timer = useRef<ReturnType<typeof setTimeout>>();
  const mounted = useRef(false);
  const key = playerId ? keyFor(worldId, playerId) : '';
  const clear = useCallback(() => {
    clearTimeout(timer.current);
    if (statuses.get(key)?.owner === owner.current) {
      statuses.delete(key);
      emit();
    }
  }, [key]);
  useEffect(() => {
    mounted.current = true;
    if (!active) clear();
    return () => {
      mounted.current = false;
      clear();
    };
  }, [active, clear]);
  const begin = useCallback(
    (requestId: string) => {
      if (!mounted.current || !active || !key || completed.current.has(requestId)) return;
      pending.current.add(requestId);
      clearTimeout(timer.current);
      statuses.set(key, { status: 'thinking', owner: owner.current });
      emit();
    },
    [active, key],
  );
  const finish = useCallback(
    (requestId: string, success: boolean) => {
      if (!pending.current.delete(requestId)) return;
      // A failed durable request may be retried with the same ID.
      if (success) completed.current.add(requestId);
      clear();
      if (success && mounted.current && active && key) {
        statuses.set(key, { status: 'speaking', owner: owner.current });
        emit();
        timer.current = setTimeout(clear, 3000);
      }
    },
    [active, key, clear],
  );
  return { begin, finish, clear };
}

export function selectCharacterBubble({
  reaction,
  speaking,
  thinking,
  activity,
}: {
  reaction?: string;
  speaking?: boolean;
  thinking?: boolean;
  activity?: string;
}) {
  if (reaction) return reaction;
  if (speaking) return '💬';
  if (thinking) return '💭';
  return activity ?? '';
}
