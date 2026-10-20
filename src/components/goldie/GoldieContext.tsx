import { createContext, useContext, useEffect } from 'react';
import type { GoldieEvent, GoldieProgress, GoldieStepId } from '../../../shared/goldie';
import type { QuestId, QuestReceipt, QuestState } from '../../../shared/goldieQuests';
export type GoldieQuestsValue = {
  state: QuestState;
  near: boolean;
  marker: '!' | '?' | null;
  receipt: QuestReceipt | null;
  notice: string;
  track: (id: QuestId) => void;
  acknowledge: (kind: 'companion' | 'goldie') => Promise<boolean>;
  go: (id: QuestId) => void;
  claim: (ids: QuestId[]) => void;
  graduate: () => void;
  read: (kind: 'pavilion_read' | 'forum_read') => void;
  dismissReceipt: () => void;
};
export type GoldieFact = { ready: boolean; target?: string };
export type GoldieContextValue = {
  quests?: GoldieQuestsValue;
  state: GoldieProgress | null;
  accountKey: string;
  universityId: string;
  active: boolean;
  visible: boolean;
  canStart: boolean;
  loaded: boolean;
  surface: string | null;
  sheet: 'welcome' | 'library' | 'help' | 'about' | 'graduation' | 'feedback' | null;
  facts: Partial<Record<GoldieStepId, GoldieFact>>;
  error: string;
  busy: boolean;
  english: boolean;
  emit: (event: GoldieEvent) => void;
  report: (step: GoldieStepId, ready: boolean, target?: string) => void;
  pause: () => void;
  resume: () => void;
  retry: () => void;
  navigate: (surface: string | null) => void;
  locate: () => Promise<void>;
  open: () => void;
  setSheet: (sheet: GoldieContextValue['sheet']) => void;
  replay: () => void;
  start: () => void;
  next?: () => void;
  previous?: () => void;
  returnToGoldie: () => void;
  approachGoldie: () => void;
};
export const GoldieContext = createContext<GoldieContextValue | null>(null);
export const useGoldie = () => useContext(GoldieContext);
export function useGoldieReady(step: GoldieStepId, ready: boolean, target?: string) {
  const guide = useGoldie();
  const report = guide?.report;
  useEffect(() => {
    report?.(step, ready, target);
    return () => report?.(step, false);
  }, [report, step, ready, target]);
}
export function useGoldieEvent(event: GoldieEvent | null) {
  const guide = useGoldie();
  const serialized = JSON.stringify(event);
  const emit = guide?.emit;
  useEffect(() => {
    if (event) emit?.(event);
  }, [emit, guide?.state?.stepId, guide?.active, serialized]);
}
