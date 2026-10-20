import { buildPetSocialFacts, contradictsPetSocialFacts, petSocialFallback } from './socialFacts';

const facts = buildPetSocialFacts({ name: '小橘', species: 'cat' }, [
  { encounterId: 'meeting-1', name: 'Abu', species: 'dog', venue: 'Nightclub' },
]);

test('projections separate self, real pets, photo scope and anonymous reports', () => {
  expect(facts.self.name).toBe('小橘');
  expect(facts.otherPets[0]).toMatchObject({ name: 'Abu', kind: 'other_player_pet' });
  const anonymous = buildPetSocialFacts(
    facts.self,
    [{ encounterId: 'meeting-1', name: 'Abu', species: 'dog', venue: 'Nightclub' }],
    true,
  );
  expect(anonymous.otherPets[0]).not.toHaveProperty('name');
  expect(anonymous.otherPets[0]).not.toHaveProperty('species');
  expect(petSocialFallback(anonymous, 'en')).not.toContain('Abu');
  expect(buildPetSocialFacts(facts.self, []).fact).toContain('does not establish');
});

test.each([
  '虽然没遇到其他宠物，但音乐很好听。',
  '这趟没有遇到别的宠物。',
  '我没见到任何人。',
  "I didn't meet any other pets on this trip.",
  'I did not meet anyone.',
  'I met no other pets.',
  'Abu是本地访客NPC。',
  'Abu was just a local NPC.',
])('rejects demonstrated contradiction: %s', (text) =>
  expect(contradictsPetSocialFacts(text, facts)).toBe(true),
);

test.each([
  '我遇到了Abu，但没有买蛋糕。',
  '我没有遇到困难。',
  '如果没遇到其他宠物，我会安静听音乐。',
  '没遇到其他宠物吗？',
  'Abu不是NPC。',
  'Abu is not an NPC.',
  'I met Abu. A local NPC played music.',
  'I watched the lights by the café.',
  'If I did not meet anyone, I would read.',
  "Didn't meet anyone?",
])('allows bounded non-contradictions: %s', (text) =>
  expect(contradictsPetSocialFacts(text, facts)).toBe(false),
);

test('missing or hidden records are not proof of absence', () => {
  const empty = buildPetSocialFacts(facts.self, []);
  expect(contradictsPetSocialFacts('I did not meet anyone.', empty)).toBe(true);
  expect(contradictsPetSocialFacts('No meetings, just cozy moments.', empty)).toBe(true);
  expect(contradictsPetSocialFacts('虽然没遇到其他小伙伴，但音乐很好听。', empty)).toBe(true);
  expect(contradictsPetSocialFacts('No shareable meeting record is available.', empty)).toBe(false);
  expect(contradictsPetSocialFacts('目前没有可以分享的相遇记录。', empty)).toBe(false);
  expect(petSocialFallback(empty, 'en')).toContain('shareable');
});
