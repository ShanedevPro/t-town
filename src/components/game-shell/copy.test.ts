import { formatCouncilDate, getCouncilStanceLabel } from './copy';

describe('council presentation copy', () => {
  test('does not expose internal stance enum values', () => {
    expect(getCouncilStanceLabel('conditional_support', 'en')).toBe('Supports with conditions');
    expect(getCouncilStanceLabel('strong_oppose', 'zh')).toBe('强烈反对');
  });

  test('formats the internal date key as a reader-facing date', () => {
    expect(formatCouncilDate('2026-07-29', 'en')).toBe('Jul 29, 2026');
    expect(formatCouncilDate('2026-07-29', 'zh')).toBe('2026年7月29日');
  });
});
