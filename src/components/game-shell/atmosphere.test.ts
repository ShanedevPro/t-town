import {
  ATMOSPHERE_VISUALS,
  getAtmospherePhase,
  getAtmospherePhaseForMinute,
  getCampusClock,
  getStreetlightIntensityForMinute,
  resolveStreetlightIntensity,
  getAtmosphereIcon,
  resolveAtmosphereMode,
  resolveAtmospherePhase,
  resolveMapAtmosphereFeature,
} from './atmosphere';

describe('campus map atmosphere', () => {
  test.each([
    ['00:00', 0, 'night'],
    ['07:59', 479, 'night'],
    ['08:00', 480, 'day'],
    ['12:00', 720, 'day'],
    ['19:59', 1199, 'day'],
    ['20:00', 1200, 'night'],
    ['23:59', 1439, 'night'],
  ] as const)('%s resolves to the expected phase', (_label, minute, phase) => {
    expect(getAtmospherePhaseForMinute(minute)).toBe(phase);
  });

  test('uses UTC+8 even when the browser timezone differs', () => {
    const timestamp = Date.UTC(2026, 7, 2, 23, 45);

    expect(getCampusClock(timestamp)).toEqual({
      hours: 7,
      minutes: 45,
      minuteOfDay: 465,
      label: '07:45',
    });
    expect(getAtmospherePhase(timestamp)).toBe('night');
  });

  test('keeps midnight and out-of-range minute calculations stable', () => {
    expect(getAtmospherePhaseForMinute(0)).toBe('night');
    expect(getAtmospherePhaseForMinute(1440 + 480)).toBe('day');
    expect(getAtmospherePhaseForMinute(-1)).toBe('night');
  });

  test('manual modes override the current campus phase', () => {
    const midnightUtc8 = Date.UTC(2026, 7, 2, 16, 0);

    expect(resolveAtmospherePhase('day', midnightUtc8)).toBe('day');
    expect(resolveAtmospherePhase('night', midnightUtc8)).toBe('night');
    expect(resolveAtmospherePhase('auto', midnightUtc8)).toBe('night');
  });

  test.each([
    ['auto', 'auto'],
    ['day', 'day'],
    ['night', 'night'],
    ['DAY', 'auto'],
    ['true', 'auto'],
    [undefined, 'auto'],
    [null, 'auto'],
  ])('normalizes stored mode %p to %s', (input, expected) => {
    expect(resolveAtmosphereMode(input)).toBe(expected);
  });

  test('only the exact true string enables the visual feature', () => {
    expect(resolveMapAtmosphereFeature('true')).toBe(true);
    expect(resolveMapAtmosphereFeature('false')).toBe(false);
    expect(resolveMapAtmosphereFeature(true)).toBe(false);
    expect(resolveMapAtmosphereFeature(undefined)).toBe(false);
  });

  test('keeps the clear night readable instead of approaching a black screen', () => {
    expect(ATMOSPHERE_VISUALS.day.brightness).toBeGreaterThan(1);
    expect(ATMOSPHERE_VISUALS.night.brightness).toBeGreaterThanOrEqual(0.96);
    expect(ATMOSPHERE_VISUALS.night.overlay).toContain('0.03');
  });
});

describe('streetlight time and mode behaviour', () => {
  test.each([
    [0, 1],
    [479, 1],
    [480, 0],
    [720, 0],
    [1199, 0],
    [1200, 1],
    [1439, 1],
  ])('minute %i gives discrete intensity %i', (minute, intensity) => {
    expect(getStreetlightIntensityForMinute(minute)).toBe(intensity);
  });

  test('switches only at 08:00 and 20:00 without intermediate opacity', () => {
    const switches: number[] = [];
    for (let minute = 0; minute < 1440; minute++) {
      const value = getStreetlightIntensityForMinute(minute);
      expect([0, 1]).toContain(value);
      if (value !== getStreetlightIntensityForMinute(minute - 1)) switches.push(minute);
    }
    expect(switches).toEqual([480, 1200]);
  });

  test('honours manual modes regardless of the current time', () => {
    const midday = Date.UTC(2026, 8, 7, 4);
    const midnight = Date.UTC(2026, 8, 7, 16);
    expect(resolveStreetlightIntensity('night', midday)).toBe(1);
    expect(resolveStreetlightIntensity('day', midnight)).toBe(0);
    expect(resolveStreetlightIntensity('auto', midday)).toBe(0);
    expect(resolveStreetlightIntensity('auto', midnight)).toBe(1);
    expect(resolveStreetlightIntensity('auto', Date.UTC(2026, 8, 7, 11, 30))).toBe(0);
    expect(getStreetlightIntensityForMinute(Number.NaN)).toBe(0);
  });

  test('uses only day and night icons', () => {
    expect(getAtmosphereIcon('night')).toBe('moon');
    expect(getAtmosphereIcon('day')).toBe('sun');
  });
});
