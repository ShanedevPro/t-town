import {
  PartnerViewabilityGate,
  visibleAreaRatio,
  reportPartnerEvent,
  subscribePartnerEvents,
} from './partnerTelemetry';
test('a new exposure needs one continuous visible second and can count again after leaving', () => {
  const gate = new PartnerViewabilityGate();
  expect(gate.sample(true, 0)).toBe(false);
  expect(gate.sample(true, 999)).toBe(false);
  expect(gate.sample(false, 1000)).toBe(false);
  expect(gate.sample(true, 1100)).toBe(false);
  expect(gate.sample(true, 2100)).toBe(true);
  expect(gate.sample(true, 10_000)).toBe(false);
  gate.sample(false, 11_000);
  gate.sample(true, 12_000);
  expect(gate.sample(true, 13_000)).toBe(true);
});
test('viewability uses intersection area and rejects zero-size images', () => {
  expect(
    visibleAreaRatio(
      { x: 50, y: 0, width: 100, height: 20 },
      { x: 0, y: 0, width: 100, height: 100 },
    ),
  ).toBe(0.5);
  expect(
    visibleAreaRatio({ x: 0, y: 0, width: 0, height: 20 }, { x: 0, y: 0, width: 100, height: 100 }),
  ).toBe(0);
});
test('preview without a transport never writes; listeners are removed on cleanup', () => {
  const events: unknown[] = [];
  const stop = subscribePartnerEvents((event) => events.push(event));
  const event = { campaignId: 'x', kind: 'switch' as const, source: 'panel' as const };
  reportPartnerEvent(event);
  stop();
  reportPartnerEvent(event);
  expect(events).toEqual([event]);
});
