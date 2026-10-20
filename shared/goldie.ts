import { transitionTour, type GoldieTourCommand } from './goldieTour';
/** Authored orientation. Only successful events from the real game advance it. */
export const GOLDIE_COURSE_VERSION = 2;
export const GOLDIE_NPC_ROLE = 'Student Development & Campus Life Officer' as const;
export const GOLDIE_STEPS = [
  { id: 'welcome', stage: 1, surface: null, event: 'acknowledge', target: '' },
  { id: 'locate', stage: 1, surface: null, event: 'located', target: '' },
  { id: 'move', stage: 1, surface: null, event: 'moved', target: '' },
  { id: 'square', stage: 2, surface: 'socialSquare', event: 'acknowledge', target: 'social-card' },
  {
    id: 'requests',
    stage: 3,
    surface: 'socialSquare',
    event: 'acknowledge',
    target: 'social-detail',
  },
  {
    id: 'messages',
    stage: 3,
    surface: 'socialSquare',
    event: 'acknowledge',
    target: 'social-messages',
  },
  {
    id: 'compose',
    stage: 4,
    surface: 'socialSquare',
    event: 'composer_opened',
    target: 'social-compose',
  },
  {
    id: 'socialDraft',
    stage: 4,
    surface: 'socialSquare',
    event: 'social_draft_saved',
    target: 'social-save-draft',
  },
  { id: 'meet', stage: 5, surface: 'contacts', event: 'npc_opened', target: 'campus-life-officer' },
  { id: 'npcReply', stage: 5, surface: 'contacts', event: 'npc_replied', target: 'npc-composer' },
  { id: 'endChat', stage: 6, surface: 'contacts', event: 'chat_ended', target: 'npc-end' },
  {
    id: 'proposalDraft',
    stage: 6,
    surface: 'contacts',
    event: 'proposal_generated',
    target: 'npc-draft',
  },
  {
    id: 'proposalSave',
    stage: 6,
    surface: 'issues',
    event: 'proposal_saved',
    target: 'issue-save-draft',
  },
  { id: 'vote', stage: 7, surface: 'issues', event: 'acknowledge', target: 'issue-votes' },
  { id: 'councilEntry', stage: 7, surface: null, event: 'council_opened', target: 'council-entry' },
  { id: 'council', stage: 7, surface: 'council', event: 'acknowledge', target: 'council-record' },
  {
    id: 'councilTime',
    stage: 7,
    surface: 'council',
    event: 'acknowledge',
    target: 'council-schedule',
  },
  {
    id: 'metrics',
    stage: 7,
    surface: 'campusOverview',
    event: 'acknowledge',
    target: 'campus-metrics',
  },
  {
    id: 'announcement',
    stage: 7,
    surface: 'bulletin',
    event: 'acknowledge',
    target: 'campus-bulletin',
  },
  { id: 'return', stage: 8, surface: null, event: 'goldie_arrived', target: '' },
  { id: 'graduate', stage: 8, surface: null, event: 'graduate', target: '' },
] as const;
export type GoldieStepId = (typeof GOLDIE_STEPS)[number]['id'];
export type GoldieSurface = (typeof GOLDIE_STEPS)[number]['surface'];
export type GoldieEvent =
  | { type: 'acknowledge'; step: GoldieStepId }
  | {
      type:
        | 'located'
        | 'moved'
        | 'composer_opened'
        | 'npc_opened'
        | 'social_draft_saved'
        | 'council_opened'
        | 'goldie_arrived'
        | 'graduate';
    }
  | {
      type: 'npc_replied' | 'chat_ended' | 'proposal_generated' | 'proposal_saved';
      sessionId: string;
    };
export type GoldieCommand =
  | GoldieTourCommand
  | { kind: 'start' | 'pause' | 'resume' | 'replay' }
  | { kind: 'event'; event: GoldieEvent };
export type GoldieProgress = {
  courseVersion: number;
  revision: number;
  status: 'active' | 'paused' | 'completed';
  stepId: GoldieStepId;
  completed: GoldieStepId[];
  graduatedAt: number | null;
  sourceSessionId: string | null;
  replay: boolean;
};
export function newGoldieProgress(): GoldieProgress {
  return {
    courseVersion: GOLDIE_COURSE_VERSION,
    revision: 0,
    status: 'active',
    stepId: 'welcome',
    completed: [],
    graduatedAt: null,
    sourceSessionId: null,
    replay: false,
  };
}
/** Old practice completion stays quiet. Unfinished simulated actions earn no live-course credit. */
export function normalizeGoldieProgress(value: unknown): GoldieProgress | null {
  if (!value || typeof value !== 'object') return null;
  const old = value as Partial<GoldieProgress>;
  if (
    (old.courseVersion === GOLDIE_COURSE_VERSION || [3, 4, 5].includes(old.courseVersion ?? 0)) &&
    GOLDIE_STEPS.some((s) => s.id === old.stepId)
  )
    return old as GoldieProgress;
  const graduatedAt = typeof old.graduatedAt === 'number' ? old.graduatedAt : null;
  return {
    ...newGoldieProgress(),
    revision: old.revision ?? 0,
    status: graduatedAt !== null ? 'completed' : 'paused',
    stepId: graduatedAt !== null ? 'graduate' : 'welcome',
    graduatedAt,
  };
}
export function currentGoldieStep(state: GoldieProgress) {
  return GOLDIE_STEPS.find((s) => s.id === state.stepId) ?? GOLDIE_STEPS[0];
}
export function shouldInviteToGoldie(state: GoldieProgress | null) {
  return state?.graduatedAt == null;
}
export function eventStep(event: GoldieEvent) {
  return GOLDIE_STEPS.find(
    (s) => s.event === event.type && (event.type !== 'acknowledge' || s.id === event.step),
  );
}
export function transitionGoldie(
  previous: GoldieProgress | null,
  command: GoldieCommand,
  now: number,
): GoldieProgress {
  if (command.kind === 'tour')
    return transitionTour(normalizeGoldieProgress(previous), command, now);
  const state = normalizeGoldieProgress(previous) ?? newGoldieProgress();
  // Stale clients cannot move a manual tour by reporting gameplay events.
  if (state.courseVersion >= 3) return state;
  if (command.kind === 'start') return state;
  if (!previous) throw new Error('Start orientation first.');
  if (command.kind === 'replay') {
    if (state.graduatedAt === null) throw new Error('Finish orientation before replaying.');
    return {
      ...newGoldieProgress(),
      revision: state.revision + 1,
      graduatedAt: state.graduatedAt,
      replay: true,
    };
  }
  if (state.status === 'completed') return state;
  if (command.kind === 'pause' || command.kind === 'resume') {
    return {
      ...state,
      revision: state.revision + 1,
      status: command.kind === 'pause' ? 'paused' : 'active',
    };
  }
  if (command.kind !== 'event') throw new Error('Unknown orientation command.');
  const event = command.event;
  const step = eventStep(event);
  if (!step) throw new Error('Unknown orientation event.');
  if (state.completed.includes(step.id)) return state;
  if (state.status !== 'active') throw new Error('Resume orientation first.');
  if (state.stepId !== step.id) throw new Error('Complete the current objective first.');
  if ('sessionId' in event) {
    if (!event.sessionId) throw new Error('A real NPC conversation is required.');
    if (event.type !== 'npc_replied' && event.sessionId !== state.sourceSessionId)
      throw new Error('Continue with the same NPC conversation.');
  }
  if (
    step.id === 'graduate' &&
    !GOLDIE_STEPS.slice(0, -1).every((s) => state.completed.includes(s.id))
  )
    throw new Error('Complete every required objective first.');
  const finished = step.id === 'graduate';
  return {
    ...state,
    revision: state.revision + 1,
    completed: [...state.completed, step.id],
    stepId: finished ? 'graduate' : GOLDIE_STEPS[GOLDIE_STEPS.indexOf(step) + 1].id,
    status: finished ? 'completed' : 'active',
    graduatedAt: finished ? (state.graduatedAt ?? now) : state.graduatedAt,
    sourceSessionId: event.type === 'npc_replied' ? event.sessionId : state.sourceSessionId,
    replay: finished ? false : state.replay,
  };
}
