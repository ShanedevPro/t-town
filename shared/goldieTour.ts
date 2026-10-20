import { GOLDIE_STEPS, newGoldieProgress, type GoldieProgress, type GoldieStepId } from './goldie';

export const GOLDIE_TOUR_VERSION = 5;
export const GOLDIE_TOUR = [
  { id: 'welcome', stage: 1, surface: null, target: '' },
  { id: 'square', stage: 2, surface: 'socialSquare', target: 'social-board' },
  { id: 'messages', stage: 3, surface: 'socialSquare', target: 'social-messages' },
  { id: 'socialDraft', stage: 4, surface: 'socialSquare', target: 'social-compose' },
  { id: 'meet', stage: 5, surface: 'contacts', target: 'resident-contact' },
  { id: 'graduate', stage: 6, surface: null, target: '' },
] as const;
export type GoldieTourCommand = {
  kind: 'tour';
  step: GoldieStepId;
  status: GoldieProgress['status'];
};
export function toGoldieTour(previous: GoldieProgress | null): GoldieProgress {
  const state = previous ?? newGoldieProgress();
  const stage = GOLDIE_STEPS.find((s) => s.id === state.stepId)?.stage ?? 1;
  const stable = GOLDIE_TOUR.find((page) => page.id === state.stepId);
  const legacy = stage <= 5 ? GOLDIE_TOUR[stage - 1]?.id : 'graduate';
  return {
    ...state,
    courseVersion: GOLDIE_TOUR_VERSION,
    stepId: state.status === 'completed' ? 'graduate' : (stable?.id ?? legacy ?? 'graduate'),
    sourceSessionId: null,
    completed: state.status === 'completed' ? GOLDIE_TOUR.map((s) => s.id) : [],
  };
}
export function tourStep(state: GoldieProgress | null) {
  const id = toGoldieTour(state).stepId;
  return GOLDIE_TOUR.find((s) => s.id === id)!;
}
/** Saves only tour position. No gameplay action or reward depends on this record. */
export function transitionTour(
  previous: GoldieProgress | null,
  command: GoldieTourCommand,
  now: number,
): GoldieProgress {
  const state = toGoldieTour(previous);
  if (['proposalSave', 'council'].includes(command.step))
    command = { ...command, step: 'graduate' };
  if (!GOLDIE_TOUR.some((s) => s.id === command.step)) throw new Error('Unknown tour page.');
  if (command.status === 'completed' && command.step !== 'graduate')
    throw new Error('Finish on the last tour page.');
  const finished = command.status === 'completed';
  return {
    ...state,
    revision: state.revision + 1,
    stepId: command.step,
    status: command.status,
    graduatedAt: finished ? (state.graduatedAt ?? now) : state.graduatedAt,
    completed: finished ? GOLDIE_TOUR.map((s) => s.id) : [],
    replay: !finished && state.graduatedAt !== null,
  };
}
