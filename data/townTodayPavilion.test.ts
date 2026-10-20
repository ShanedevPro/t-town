import { advancePavilionVisit } from './townTodayPavilion';

describe('pavilion visit edge trigger', () => {
  const outside = { x: 6, y: 14 };
  const inside = { x: 4, y: 14 };
  test('does not open on login, then opens once per walking visit', () => {
    const login = advancePavilionVisit(undefined, inside, true);
    expect(login.open).toBe(false);
    expect(advancePavilionVisit(login.visit, inside, true).open).toBe(false);
    const leave = advancePavilionVisit(login.visit, outside, true);
    const enter = advancePavilionVisit(leave.visit, inside, true);
    expect(enter.open).toBe(true);
    expect(advancePavilionVisit(enter.visit, inside, true).open).toBe(false);
    const again = advancePavilionVisit(enter.visit, outside, true);
    expect(advancePavilionVisit(again.visit, inside, true).open).toBe(true);
  });
  test('consumes entry behind another dialog without reopening on close', () => {
    const start = advancePavilionVisit(undefined, outside, true);
    const blocked = advancePavilionVisit(start.visit, inside, false);
    expect(blocked.open).toBe(false);
    expect(advancePavilionVisit(blocked.visit, inside, true).open).toBe(false);
  });
  test('small boundary jitter does not create a second visit', () => {
    const start = advancePavilionVisit(undefined, outside, true);
    const enter = advancePavilionVisit(start.visit, { x: 4.4, y: 14 }, true);
    const edge = advancePavilionVisit(enter.visit, { x: 4.6, y: 14 }, true);
    expect(edge.visit.inside).toBe(true);
    expect(advancePavilionVisit(edge.visit, { x: 4.4, y: 14 }, true).open).toBe(false);
  });
});
