import { GOLDIE_STEPS, newGoldieProgress } from './goldie';
import { GOLDIE_TOUR, toGoldieTour, transitionTour } from './goldieTour';
test('all old objectives map to their existing chapter, without resetting progress', () => {
  for (const step of GOLDIE_STEPS) {
    const mapped = toGoldieTour({ ...newGoldieProgress(), stepId: step.id, revision: 7 });
    expect(mapped.stepId).toBe(step.stage <= 5 ? GOLDIE_TOUR[step.stage - 1].id : 'graduate');
    expect(mapped.revision).toBe(7);
    expect(mapped.sourceSessionId).toBeNull();
  }
});
test('a tour can go forward and backward, pause, resume and finish without gameplay', () => {
  let state = toGoldieTour(null);
  for (const page of GOLDIE_TOUR)
    state = transitionTour(state, { kind: 'tour', step: page.id, status: 'active' }, 1);
  state = transitionTour(state, { kind: 'tour', step: 'square', status: 'paused' }, 2);
  expect(state.status).toBe('paused');
  state = transitionTour(state, { kind: 'tour', step: 'square', status: 'active' }, 3);
  expect(state.stepId).toBe('square');
  state = transitionTour(state, { kind: 'tour', step: 'graduate', status: 'completed' }, 4);
  expect(state.graduatedAt).toBe(4);
  expect(state.completed).toHaveLength(GOLDIE_TOUR.length);
  state = transitionTour(state, { kind: 'tour', step: 'welcome', status: 'active' }, 5);
  expect(state.replay).toBe(true);
  expect(state.graduatedAt).toBe(4);
});
test('completed students stay completed; invalid pages and premature finish are rejected', () => {
  expect(
    toGoldieTour({ ...newGoldieProgress(), status: 'completed', graduatedAt: 10 }).status,
  ).toBe('completed');
  expect(() =>
    transitionTour(null, { kind: 'tour', step: 'npcReply', status: 'active' }, 1),
  ).toThrow();
  expect(() =>
    transitionTour(null, { kind: 'tour', step: 'welcome', status: 'completed' }, 1),
  ).toThrow();
});
