import {
  GOLDIE_STEPS,
  newGoldieProgress,
  normalizeGoldieProgress,
  transitionGoldie,
  shouldInviteToGoldie,
  type GoldieEvent,
} from './goldie';
const events: GoldieEvent[] = [
  { type: 'acknowledge', step: 'welcome' },
  { type: 'located' },
  { type: 'moved' },
  { type: 'acknowledge', step: 'square' },
  { type: 'acknowledge', step: 'requests' },
  { type: 'acknowledge', step: 'messages' },
  { type: 'composer_opened' },
  { type: 'social_draft_saved' },
  { type: 'npc_opened' },
  { type: 'npc_replied', sessionId: 'real-session' },
  { type: 'chat_ended', sessionId: 'real-session' },
  { type: 'proposal_generated', sessionId: 'real-session' },
  { type: 'proposal_saved', sessionId: 'real-session' },
  { type: 'acknowledge', step: 'vote' },
  { type: 'council_opened' },
  { type: 'acknowledge', step: 'council' },
  { type: 'acknowledge', step: 'councilTime' },
  { type: 'acknowledge', step: 'metrics' },
  { type: 'acknowledge', step: 'announcement' },
  { type: 'goldie_arrived' },
  { type: 'graduate' },
];
function finish() {
  return events.reduce(
    (s, event) => transitionGoldie(s, { kind: 'event', event }, 100),
    newGoldieProgress(),
  );
}
test('the live course finishes without publishing, contacting a human, voting, or waiting for council', () => {
  const state = finish();
  expect(state.status).toBe('completed');
  expect(state.completed).toHaveLength(GOLDIE_STEPS.length);
  expect(state.graduatedAt).toBe(100);
  expect(shouldInviteToGoldie(state)).toBe(false);
});
test('closing, acknowledging an action, and returning early cannot graduate', () => {
  let state = newGoldieProgress();
  expect(() =>
    transitionGoldie(state, { kind: 'event', event: { type: 'graduate' } }, 1),
  ).toThrow();
  state = transitionGoldie(state, { kind: 'pause' }, 1);
  expect(state.graduatedAt).toBeNull();
  expect(() => transitionGoldie(state, { kind: 'event', event: events[0] }, 1)).toThrow();
  state = transitionGoldie(state, { kind: 'resume' }, 2);
  state = transitionGoldie(state, { kind: 'event', event: events[0] }, 3);
  expect(() =>
    transitionGoldie(state, { kind: 'event', event: { type: 'acknowledge', step: 'locate' } }, 3),
  ).toThrow();
});
test('a draft must remain connected to the conversation that received a reply', () => {
  const state = events
    .slice(0, 10)
    .reduce((s, event) => transitionGoldie(s, { kind: 'event', event }, 1), newGoldieProgress());
  expect(() =>
    transitionGoldie(
      state,
      { kind: 'event', event: { type: 'chat_ended', sessionId: 'someone-else' } },
      2,
    ),
  ).toThrow('same NPC');
  expect(state.stepId).toBe('endChat');
});
test('completed events are idempotent after refresh and replay preserves graduation', () => {
  let state = finish();
  expect(transitionGoldie(state, { kind: 'event', event: events[0] }, 101)).toEqual(state);
  state = transitionGoldie(JSON.parse(JSON.stringify(state)), { kind: 'replay' }, 102);
  state = transitionGoldie(state, { kind: 'pause' }, 103);
  expect(shouldInviteToGoldie(state)).toBe(false);
  state = transitionGoldie(state, { kind: 'resume' }, 104);
  for (const event of events) state = transitionGoldie(state, { kind: 'event', event }, 105);
  expect(state.graduatedAt).toBe(100);
  expect(state.replay).toBe(false);
});
test('legacy practice progress restarts the live course; legacy graduation remains quiet', () => {
  expect(
    normalizeGoldieProgress({
      courseVersion: 1,
      revision: 6,
      status: 'active',
      completed: ['welcome', 'square'],
      graduatedAt: null,
    }),
  ).toMatchObject({
    courseVersion: 2,
    revision: 6,
    stepId: 'welcome',
    status: 'paused',
    completed: [],
  });
  const completed = normalizeGoldieProgress({ courseVersion: 1, revision: 30, graduatedAt: 0 });
  expect(completed?.status).toBe('completed');
  expect(shouldInviteToGoldie(completed)).toBe(false);
});

test('manual tour ignores late gameplay events from an old browser', () => {
  const state = transitionGoldie(
    newGoldieProgress(),
    { kind: 'tour', step: 'proposalSave', status: 'active' },
    1,
  );
  expect(state.courseVersion).toBe(5);
  expect(
    transitionGoldie(
      state,
      { kind: 'event', event: { type: 'proposal_saved', sessionId: 'old' } },
      2,
    ),
  ).toEqual(state);
});
