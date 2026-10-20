import { petReportHighlights } from './reportHighlights';
const event = (step: number, extra = {}) => ({
  _id: String(step),
  step,
  venue: 'cafe',
  coinReward: 0,
  grantedItemIds: [],
  isMajorSetback: false,
  ...extra,
});
test('selects later story, find and help instead of the first three quiet records', () => {
  const events = [
    event(0),
    event(1),
    event(2),
    event(3, { storyId: 'book' }),
    event(4, { grantedItemIds: ['real-find'] }),
    event(5, { coinReward: 5 }),
  ];
  expect(petReportHighlights(events)).toEqual(events.slice(3));
  expect(events[0].step).toBe(0);
});
test('prefers distinct places and preserves actual chronological records', () => {
  const events = [event(0), event(1), event(2, { venue: 'market' }), event(3, { venue: 'music' })];
  expect(petReportHighlights(events).map((event) => event.step)).toEqual([0, 2, 3]);
  expect(petReportHighlights([])).toEqual([]);
});
