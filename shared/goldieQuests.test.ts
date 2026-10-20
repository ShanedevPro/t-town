import {
  GOLDIE_QUESTS,
  initialQuestState,
  questMarker,
  questObjective,
  questStatus,
  effectiveTrackedQuest,
} from './goldieQuests';

test('one objective follows the story while ready rewards wait', () => {
  const state = initialQuestState();
  expect(questObjective(state).quest.id).toBe('companion');
  state.facts.push('pet_named');
  expect(questObjective(state).destination).toBe('pet');
  state.companionWelcomeSeenAt = 1;
  expect(questObjective(state).destination).toBe('goldie');
  state.facts.push('moved', 'goldie_met');
  expect(questObjective(state).destination).toBe('pavilion');
  expect(questMarker(state)).toBe('?');
  state.claimed.push('companion', 'first_steps');
  state.goldieWelcomeSeenAt = 1;
  expect(questMarker(state)).toBeNull();
  state.facts.push('pavilion_read', 'plan_saved');
  expect(questObjective(state).finishing).toBe(true);
  state.claimed.push('pavilion', 'preparation');
  expect(questMarker(state)).toBe('?');
  state.graduatedAt = 1;
  expect(questMarker(state)).toBeNull();
});
test('future quests stay inspectable without all appearing in progress', () => {
  const state = initialQuestState();
  expect(
    GOLDIE_QUESTS.map((q) => questStatus(q, state)).filter((s) => s === 'active'),
  ).toHaveLength(1);
  expect(questStatus(GOLDIE_QUESTS.find((q) => q.id === 'pavilion')!, state)).toBe('later');
  state.facts.push('plan_saved');
  expect(questStatus(GOLDIE_QUESTS.find((q) => q.id === 'preparation')!, state)).toBe('ready');
  state.claimed.push('preparation');
  expect(questStatus(GOLDIE_QUESTS.find((q) => q.id === 'preparation')!, state)).toBe('claimed');
});
test('an explicitly tracked optional quest stays selected and returns to Goldie only for its reward', () => {
  const state = initialQuestState();
  state.tracked = 'forum';
  expect(effectiveTrackedQuest(state)).toBe('forum');
  expect(questObjective(state).destination).toBe('forum');
  state.facts.push('forum_read');
  expect(questObjective(state).destination).toBe('goldie');
});
