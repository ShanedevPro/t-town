import { useCallback, useEffect, useRef, useState } from 'react';
import { useMutation, useQuery } from 'convex/react';
import { makeFunctionReference } from 'convex/server';
import { useTranslation } from 'react-i18next';
import type { GoldieProgress } from '../../../shared/goldie';
import {
  GOLDIE_TOUR,
  toGoldieTour,
  tourStep,
  transitionTour,
  type GoldieTourCommand,
} from '../../../shared/goldieTour';
import type { CampusIdentityArgs } from '../game-shell/campusIdentity';
import type { GoldieContextValue } from './GoldieContext';
import { readLocalDraft, writeLocalDraft, removeLocalDraft } from './drafts';

type Pending = { requestId: string; command: GoldieTourCommand; expectedRevision?: number };
const getProgress = makeFunctionReference<'query', CampusIdentityArgs, GoldieProgress | null>(
  'campusOnboarding:getProgress',
);
const applyCommand = makeFunctionReference<
  'mutation',
  CampusIdentityArgs & { expectedRevision: number; requestId: string; command: GoldieTourCommand },
  GoldieProgress
>('campusOnboarding:applyCommand');
export async function withProgressDeadline<T>(request: Promise<T>, duration = 10_000): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      request,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('Progress sync timed out')), duration);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export function useGoldieController(options: {
  accountKey: string;
  universityId: string;
  campusIdentityArgs: CampusIdentityArgs;
  available: boolean;
  canStart: boolean;
  surface: string | null;
  navigate: (surface: string | null) => void;
  locate: () => Promise<boolean>;
  returnToGoldie: () => void;
  approachGoldie: () => void;
}): GoldieContextValue {
  const { i18n } = useTranslation();
  const english = i18n.resolvedLanguage?.startsWith('en') ?? false;
  const server = useQuery(getProgress, options.available ? options.campusIdentityArgs : 'skip');
  const save = useMutation(applyCommand);
  const owner = `${options.accountKey}:${options.universityId}`;
  const [state, setState] = useState<GoldieProgress | null>(null);
  const [visible, setVisible] = useState(false);
  const [sheet, setSheet] = useState<GoldieContextValue['sheet']>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [loadedOwner, setLoadedOwner] = useState('');
  const stateRef = useRef<GoldieProgress | null>(null);
  const account = useRef('');
  const revision = useRef(-1);
  const queue = useRef<Pending[]>([]);
  const flushing = useRef(false);
  const alive = useRef(true);
  const refs = useRef({ options, english, save, owner });
  refs.current = { options, english, save, owner };
  const queueKey = (key: string) => `ttown:goldie:pending:v3:${key}`;
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const flush = useCallback(async function drain() {
    if (flushing.current || !queue.current.length || !refs.current.options.canStart) return;
    const accountId = account.current;
    const identity = refs.current.options.campusIdentityArgs;
    flushing.current = true;
    setBusy(true);
    setError('');
    try {
      while (queue.current.length && alive.current && account.current === accountId) {
        const item = queue.current[0];
        item.expectedRevision ??= revision.current;
        writeLocalDraft(queueKey(accountId), queue.current);
        const result = await withProgressDeadline(
          refs.current.save({ ...identity, ...item, expectedRevision: item.expectedRevision }),
        );
        if (!alive.current || account.current !== accountId) return;
        revision.current = Math.max(revision.current, result.revision);
        queue.current.shift();
        if (queue.current.length) writeLocalDraft(queueKey(accountId), queue.current);
        else {
          removeLocalDraft(queueKey(accountId));
          stateRef.current = toGoldieTour(result);
          setState(stateRef.current);
        }
      }
    } catch {
      if (alive.current && account.current === accountId)
        setError(
          refs.current.english
            ? 'Progress has not synced yet. You can keep exploring and retry sync.'
            : '进度暂未同步，你可以继续浏览，稍后重试同步。',
        );
    } finally {
      flushing.current = false;
      if (alive.current && account.current === accountId) setBusy(false);
      if (alive.current && account.current !== accountId && queue.current.length) void drain();
    }
  }, []);

  useEffect(() => {
    if (account.current !== owner) {
      account.current = owner;
      stateRef.current = null;
      queue.current = [];
      revision.current = -1;
      setState(null);
      setVisible(false);
      setSheet(null);
      setError('');
      setLoadedOwner('');
    }
    if (!options.available || !options.accountKey || server === undefined) return;
    revision.current = Math.max(revision.current, server?.revision ?? -1);
    if (loadedOwner !== owner) {
      const pending = readLocalDraft<Pending[]>(queueKey(owner));
      queue.current = Array.isArray(pending)
        ? pending
            .filter(
              (p) =>
                typeof p?.requestId === 'string' &&
                p.command?.kind === 'tour' &&
                GOLDIE_TOUR.some((s) => s.id === p.command.step) &&
                ['active', 'paused', 'completed'].includes(p.command.status),
            )
            .slice(-40)
        : [];
      let next = toGoldieTour(server);
      for (const item of queue.current) next = transitionTour(next, item.command, Date.now());
      stateRef.current = next;
      setState(next);
      setLoadedOwner(owner);
      setVisible(options.canStart && next.status === 'active');
      if (queue.current.length) void flush();
    } else if (
      !queue.current.length &&
      server &&
      server.revision >= (stateRef.current?.revision ?? -1)
    ) {
      stateRef.current = toGoldieTour(server);
      setState(stateRef.current);
      if (server.status !== 'active') setVisible(false);
    }
  }, [owner, options.available, options.accountKey, options.canStart, server, loadedOwner, flush]);

  const go = useCallback(
    (step: GoldieTourCommand['step'], status: GoldieProgress['status'] = 'active') => {
      if (!refs.current.options.canStart || account.current !== refs.current.owner) return;
      const command: GoldieTourCommand = { kind: 'tour', step, status };
      const next = transitionTour(stateRef.current, command, Date.now());
      stateRef.current = next;
      setState(next);
      const pending = { requestId: crypto.randomUUID(), command };
      // Keep the in-flight request stable, but only the latest unsent position matters.
      if (queue.current.length > 1) queue.current.splice(1, queue.current.length - 1, pending);
      else queue.current.push(pending);
      writeLocalDraft(queueKey(account.current), queue.current);
      setVisible(status === 'active');
      setSheet(null);
      if (status !== 'paused') refs.current.options.navigate(tourStep(next).surface);
      void flush();
    },
    [flush],
  );
  const resume = useCallback(() => go(tourStep(stateRef.current).id), [go]);
  const pause = useCallback(() => go(tourStep(stateRef.current).id, 'paused'), [go]);
  const open = useCallback(() => {
    setVisible(false);
    setSheet('library');
  }, []);
  const next = useCallback(() => {
    const index = tourStep(stateRef.current).stage - 1;
    const last = GOLDIE_TOUR.length - 1;
    go(GOLDIE_TOUR[Math.min(index + 1, last)].id, index === last ? 'completed' : 'active');
  }, [go]);
  const previous = useCallback(
    () => go(GOLDIE_TOUR[Math.max(tourStep(stateRef.current).stage - 2, 0)].id),
    [go],
  );
  const retry = useCallback(() => {
    if (queue.current[0]) queue.current[0].expectedRevision = revision.current;
    void flush();
  }, [flush]);
  const emit = useCallback(() => {}, []);
  const report = useCallback(() => {}, []);
  return {
    state,
    accountKey: options.accountKey,
    universityId: options.universityId,
    active: options.canStart && visible && !sheet && state?.status === 'active',
    visible,
    canStart: options.canStart,
    loaded: loadedOwner === owner && Boolean(options.accountKey),
    surface: options.surface,
    sheet,
    facts: {},
    busy,
    error,
    english,
    emit,
    report,
    pause,
    resume,
    retry,
    open,
    start: next,
    next,
    previous,
    setSheet,
    navigate: options.navigate,
    locate: async () => {
      await options.locate();
    },
    returnToGoldie: options.returnToGoldie,
    approachGoldie: options.approachGoldie,
    replay: () => go('welcome'),
  };
}
