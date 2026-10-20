import { questErrorMessage } from './errors';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useMutation, useQuery } from 'convex/react';
import { useTranslation } from 'react-i18next';
import type { Id } from '../../../convex/_generated/dataModel';
import type { CampusIdentityArgs } from '../game-shell/campusIdentity';
import type { GoldieContextValue } from './GoldieContext';
import {
  GOLDIE_QUESTS,
  initialQuestState,
  questComplete,
  questMarker,
  type QuestId,
  type QuestReceipt,
} from '../../../shared/goldieQuests';
import { TOWN_TODAY_PAVILION } from '../../../data/townTodayPavilion';
import { questApi, type QuestVisit } from './questApi';
import { readLocalDraft, writeLocalDraft, removeLocalDraft } from './drafts';
import { withProgressDeadline } from './useGoldieController';

export function useGoldieQuestController(options: {
  accountKey: string;
  universityId: string;
  campusIdentityArgs: CampusIdentityArgs;
  available: boolean;
  canStart: boolean;
  surface: string | null;
  worldId?: Id<'worlds'>;
  position?: { x: number; y: number };
  moving: boolean;
  near: boolean;
  automaticWelcomeBlocked?: boolean;
  navigate: (surface: string | null) => void;
  locate: () => Promise<boolean>;
  returnToGoldie: () => void;
  approachGoldie: () => void;
}): GoldieContextValue {
  const { i18n } = useTranslation();
  const english = i18n.resolvedLanguage?.startsWith('en') ?? false;
  const server = useQuery(
    questApi.getState,
    options.available ? options.campusIdentityArgs : 'skip',
  );
  const acknowledgeIntroduction = useMutation(questApi.acknowledge);
  const prefs = useMutation(questApi.preferences);
  const visit = useMutation(questApi.visit);
  const claim = useMutation(questApi.claim);
  const graduate = useMutation(questApi.graduate);
  const state = server ?? initialQuestState();
  const owner = `${import.meta.env.VITE_CONVEX_URL}:${options.accountKey}:${options.universityId}`;
  const [sheet, setSheet] = useState<GoldieContextValue['sheet']>(null);
  const [receipt, setReceipt] = useState<QuestReceipt | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const mounted = useRef(true);
  const retryRef = useRef<(() => Promise<unknown>) | null>(null);
  const actionLock = useRef(false);
  const queue = useRef<QuestVisit[]>([]);
  const flushing = useRef(false);
  const observedPosition = useRef<{ x: number; y: number }>();
  const prevComplete = useRef<Set<string>>();
  const refs = useRef({ options, visit, state, owner, english });
  refs.current = { options, visit, state, owner, english };
  const queueKey = (key: string) => `ttown:goldie:quests:visits:${key}`;
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const run = useCallback(async (job: () => Promise<unknown>) => {
    if (actionLock.current) return false;
    const account = refs.current.owner;
    actionLock.current = true;
    setBusy(true);
    setError('');
    retryRef.current = job;
    try {
      await withProgressDeadline(job());
      if (refs.current.owner === account) retryRef.current = null;
      return mounted.current && refs.current.owner === account;
    } catch (e) {
      if (mounted.current && refs.current.owner === account)
        setError(questErrorMessage(e, refs.current.english));
      return false;
    } finally {
      actionLock.current = false;
      if (mounted.current && refs.current.owner === account) setBusy(false);
    }
  }, []);
  const flush = useCallback(async () => {
    if (flushing.current || !refs.current.options.available) return;
    const account = refs.current.owner;
    flushing.current = true;
    try {
      while (queue.current.length && account === refs.current.owner && mounted.current) {
        await withProgressDeadline(
          refs.current.visit({ ...refs.current.options.campusIdentityArgs, ...queue.current[0] }),
        );
        if (account !== refs.current.owner) return;
        queue.current.shift();
        if (queue.current.length) writeLocalDraft(queueKey(account), queue.current);
        else removeLocalDraft(queueKey(account));
      }
    } catch {
      if (mounted.current && account === refs.current.owner)
        setError(questErrorMessage(undefined, refs.current.english));
    } finally {
      flushing.current = false;
      if (mounted.current && account !== refs.current.owner && queue.current.length) void flush();
    }
  }, []);
  useEffect(() => {
    setSheet(null);
    setReceipt(null);
    setNotice('');
    setError('');
    retryRef.current = null;
    observedPosition.current = undefined;
    prevComplete.current = undefined;
    const pending = readLocalDraft<QuestVisit[]>(queueKey(owner));
    queue.current = Array.isArray(pending)
      ? pending
          .filter(
            (p) =>
              ['position', 'goldie', 'pavilion_read', 'forum_read'].includes(p?.kind) &&
              typeof p.worldId === 'string' &&
              Number.isFinite(p.reportedPosition?.x) &&
              Number.isFinite(p.reportedPosition?.y),
          )
          .slice(0, 12)
      : [];
    void flush();
  }, [owner, flush]);
  useEffect(() => {
    const retry = () => {
      void flush();
    };
    window.addEventListener('online', retry);
    return () => window.removeEventListener('online', retry);
  }, [flush]);
  const record = useCallback(
    (kind: QuestVisit['kind']) => {
      const { options: o, state: current, owner: account } = refs.current;
      if (!o.available || !o.position || !o.worldId) return;
      const fact = kind === 'goldie' ? 'goldie_met' : kind === 'position' ? 'moved' : kind;
      if (current.facts.includes(fact)) return;
      if (
        kind === 'pavilion_read' &&
        (!current.facts.includes('pet_named') ||
          Math.hypot(
            o.position.x - TOWN_TODAY_PAVILION.readingTile.x,
            o.position.y - TOWN_TODAY_PAVILION.readingTile.y,
          ) > 1.2)
      )
        return;
      const item: QuestVisit = { kind, worldId: o.worldId, reportedPosition: { ...o.position } };
      const duplicate = queue.current.some((p) => JSON.stringify(p) === JSON.stringify(item));
      if (!duplicate && queue.current.length < 12) {
        queue.current.push(item);
        writeLocalDraft(queueKey(account), queue.current);
      }
      void flush();
    },
    [flush],
  );
  useEffect(() => {
    if (
      server === undefined ||
      !options.position ||
      options.moving ||
      !options.available ||
      state.facts.includes('moved')
    )
      return;
    const previous = observedPosition.current;
    if (
      !previous ||
      Math.hypot(options.position.x - previous.x, options.position.y - previous.y) > 0.25
    ) {
      observedPosition.current = { ...options.position };
      record('position');
    }
  }, [server, options.position?.x, options.position?.y, options.moving, options.available, record]);
  useEffect(() => {
    if (!server) return;
    const completed = new Set(
      GOLDIE_QUESTS.filter((q) => questComplete(q, server.facts)).map((q) => q.id),
    );
    if (
      prevComplete.current &&
      !server.graduatedAt &&
      !server.paused &&
      [...completed].some((id) => !prevComplete.current!.has(id))
    )
      setNotice(
        english
          ? 'Quest complete. Your reward will wait with Goldie.'
          : '任务完成！奖励会在小金那里等你。',
      );
    prevComplete.current = completed;
  }, [server, english]);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(''), 4500);
    return () => clearTimeout(timer);
  }, [notice]);
  const open = useCallback(() => {
    setSheet('library');
    if (refs.current.options.near) record('goldie');
  }, [record]);
  const emit = useCallback(
    (event: { type: string }) => {
      if (event.type === 'moved') record('position');
      if (event.type === 'goldie_arrived') {
        record('goldie');
        const current = refs.current;
        if (
          !current.options.surface &&
          (current.state.graduatedAt || current.state.goldieWelcomeSeenAt)
        )
          setSheet('library');
      }
    },
    [record],
  );
  // Resume an interrupted first arrival from durable evidence without stacking feature modals.
  useEffect(() => {
    if (
      server &&
      options.near &&
      !options.moving &&
      !options.automaticWelcomeBlocked &&
      !options.surface &&
      !sheet &&
      state.facts.includes('goldie_met') &&
      !state.goldieWelcomeSeenAt &&
      !state.graduatedAt &&
      (!state.facts.includes('pet_named') || state.companionWelcomeSeenAt)
    )
      setSheet('welcome');
  }, [
    server,
    options.near,
    options.moving,
    options.automaticWelcomeBlocked,
    options.surface,
    sheet,
    state.goldieWelcomeSeenAt,
    state.companionWelcomeSeenAt,
    state.graduatedAt,
  ]);
  const report = useCallback(() => {}, []);
  const changePrefs = (change: { tracked?: QuestId; paused?: boolean }) => {
    void run(() => prefs({ ...options.campusIdentityArgs, ...change }));
  };
  const go = (id: QuestId) => {
    const quest = GOLDIE_QUESTS.find((q) => q.id === id)!;
    setSheet(null);
    if (questComplete(quest, state.facts) && !state.claimed.includes(id)) options.approachGoldie();
    else options.navigate(quest.destination);
  };
  const claimRewards = (ids: QuestId[]) => {
    if (!options.near) {
      setSheet(null);
      options.approachGoldie();
      return;
    }
    if (!options.position || !options.worldId) return;
    const account = owner;
    const key = `ttown:goldie:quests:claim:${owner}:${[...ids].sort().join(',')}`;
    const requestId = readLocalDraft<string>(key) || crypto.randomUUID();
    writeLocalDraft(key, requestId);
    const args = {
      ...options.campusIdentityArgs,
      worldId: options.worldId,
      reportedPosition: { ...options.position },
      questIds: ids,
      requestId,
    };
    void run(async () => {
      const result = await claim(args);
      removeLocalDraft(key);
      if (refs.current.owner === account && mounted.current) {
        setReceipt(result);
        setSheet('library');
      }
    });
  };
  const finish = () => {
    if (!options.near) {
      setSheet(null);
      options.approachGoldie();
      return;
    }
    if (!options.position || !options.worldId) return;
    const account = owner;
    const args = {
      ...options.campusIdentityArgs,
      worldId: options.worldId,
      reportedPosition: { ...options.position },
    };
    void run(async () => {
      await graduate(args);
      if (refs.current.owner === account && mounted.current) setSheet('graduation');
    });
  };
  const acknowledge = (kind: 'companion' | 'goldie') => {
    const o = refs.current.options;
    return run(() =>
      acknowledgeIntroduction({
        ...o.campusIdentityArgs,
        kind,
        ...(kind === 'goldie' ? { worldId: o.worldId, reportedPosition: o.position } : {}),
      }),
    );
  };
  return {
    quests: {
      state,
      near: options.near,
      marker: server ? questMarker(state) : null,
      acknowledge,
      receipt,
      notice,
      track: (id) => changePrefs({ tracked: id, paused: false }),
      go,
      claim: claimRewards,
      graduate: finish,
      read: record,
      dismissReceipt: () => setReceipt(null),
    },
    state: {
      courseVersion: 6,
      revision: 0,
      sourceSessionId: null,
      stepId: 'move',
      completed: [],
      status: state.graduatedAt ? 'completed' : state.paused ? 'paused' : 'active',
      graduatedAt: state.graduatedAt ?? null,
      replay: false,
    },
    accountKey: options.accountKey,
    universityId: options.universityId,
    loaded: server !== undefined,
    active: options.canStart && !state.paused && !state.graduatedAt,
    visible: !state.paused && !state.graduatedAt,
    canStart: options.canStart,
    surface: options.surface,
    sheet,
    facts: {},
    busy,
    error,
    english,
    emit,
    report,
    pause: () => changePrefs({ paused: true }),
    resume: () => changePrefs({ paused: false }),
    retry: () => {
      setError('');
      void flush();
      if (retryRef.current) void run(retryRef.current);
    },
    open,
    start: open,
    setSheet,
    navigate: options.navigate,
    locate: async () => {
      await options.locate();
    },
    returnToGoldie: options.returnToGoldie,
    approachGoldie: options.approachGoldie,
    replay: open,
  };
}
