import {
  HOMECOMING_CONTENT_VERSION as version,
  homecomingHighlight,
  fallbackHomecoming,
  validateHomecomingOutput,
  homecomingTimeIsGrounded,
  PET_ENCOUNTER_CHANCE,
  passesPetEncounterRoll,
} from './homecoming';
import { legalPetOpportunities } from './opportunities';
import { petVenueLabel } from './simulation';
import { petInterestScore } from './interests';

const base = {
  now: Date.UTC(2026, 8, 27, 12),
  seed: 'homecoming',
  step: 0,
  energy: 100,
  budget: 20,
  coinPaid: false,
  chapters: {},
  previousActions: [],
  owned: [],
};
test('new choices use nightclub and PC cafe facts; old versions retain authored facts', () => {
  const old = legalPetOpportunities({ ...base, contentVersion: 'pet-adventure-v2' });
  const next = legalPetOpportunities({ ...base, contentVersion: version });
  expect(old.find((c) => c.id === 'story:music:1')?.description).toContain('band');
  expect(next.find((c) => c.id === 'story:music:1')?.description).toContain('DJ');
  for (const c of next.filter((c) => ['music_stage', 'arcade'].includes(c.venue)))
    expect(c.description + c.descriptionZh).not.toMatch(/arcade|band|karaoke|街机|乐队|KTV|台球/iu);
  expect(next.some((c) => c.id === 'activity:wdk-team-photo')).toBe(false);
  expect(petVenueLabel('music_stage', 'zh', version)).toBe('夜店');
  expect(petVenueLabel('arcade', 'zh', version)).toBe('网吧');
  expect(petVenueLabel('arcade', 'en', 'pet-adventure-v2')).toBe('Arcade');
});
test('conditional social weights are stable, symmetric, nonzero everywhere, highest at club', () => {
  const counts = Object.fromEntries(Object.keys(PET_ENCOUNTER_CHANCE).map((venue) => [venue, 0]));
  for (let i = 0; i < 10000; i++)
    for (const venue of Object.keys(
      PET_ENCOUNTER_CHANCE,
    ) as (keyof typeof PET_ENCOUNTER_CHANCE)[]) {
      const passed = passesPetEncounterRoll(venue, `a${i}`, `b${i}`);
      expect(passed).toBe(passesPetEncounterRoll(venue, `b${i}`, `a${i}`));
      if (passed) counts[venue]++;
    }
  for (const [venue, chance] of Object.entries(PET_ENCOUNTER_CHANCE)) {
    expect(Math.abs(counts[venue] / 10000 - chance)).toBeLessThan(0.03);
    if (venue !== 'music_stage') expect(counts.music_stage).toBeGreaterThan(counts[venue]);
  }
});
test('social mission weights never override quiet intent or opt-out', () => {
  expect(petInterestScore('music_stage', '认识朋友', '', version, true)).toBe(2);
  expect(petInterestScore('music_stage', '认识朋友', '', version, false)).toBe(0);
  expect(petInterestScore('music_stage', '安静独自休息，不要社交', '', version, true)).toBe(-3);
  expect(petInterestScore('arcade', '去网吧玩电脑', '', version)).toBe(3);
});
test('report schema rejects unknown events, empty and oversized outputs', () => {
  const valid = { title: '回家啦', text: '我在咖啡馆休息了一会儿。', eventIds: ['saved'] };
  expect(validateHomecomingOutput(valid, ['saved'])).toEqual({
    title: valid.title,
    text: valid.text,
  });
  for (const bad of [
    { ...valid, eventIds: ['invented'] },
    { ...valid, eventIds: [] },
    { ...valid, text: '' },
    { ...valid, text: '🦊'.repeat(361) },
    { ...valid, title: '<div>' },
  ])
    expect(validateHomecomingOutput(bad, ['saved'])).toBeNull();
});
test('night trips cannot acquire an invented afternoon or dawn in their report', () => {
  const start = Date.UTC(2026, 8, 27, 12);
  expect(homecomingTimeIsGrounded('咖啡馆的静谧午后', start, start + 300000)).toBe(false);
  expect(homecomingTimeIsGrounded('咖啡馆的安静时光', start, start + 300000)).toBe(true);
  expect(homecomingTimeIsGrounded('Saw dawn', start, start + 8 * 3600000)).toBe(true);
});
test('highlight and fallback use only stored events, including empty and bilingual trips', () => {
  const events = [
    {
      _id: 'one',
      venue: 'cafe' as const,
      actionId: 'rest',
      description: 'Rested.',
      descriptionZh: '歇了一会儿。',
      grantedItemIds: [],
    },
  ];
  expect(homecomingHighlight(events)?._id).toBe('one');
  expect(fallbackHomecoming(events, 'zh').text).toBe('歇了一会儿。');
  expect(fallbackHomecoming([], 'en').text).toContain('No activities');
  expect(events).toHaveLength(1);
});
