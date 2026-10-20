import { parseSignalInterests, interestKey } from '../shared/signalDiscovery';

test('custom interests have no preset vocabulary or three-tag selection cap', () => {
  expect(parseSignalInterests('看展，Coffee, coffee, 散步, 编程, 睡觉')).toEqual([
    '看展',
    'Coffee',
    '散步',
    '编程',
    '睡觉',
  ]);
  expect(parseSignalInterests('  ')).toEqual([]);
  expect(interestKey('ＣＯＦＦＥＥ')).toBe(interestKey('coffee'));
});
test('rejects oversized input without silently losing user text', () => {
  expect(() => parseSignalInterests('x'.repeat(25))).toThrow();
  expect(() => parseSignalInterests('a,'.repeat(70))).toThrow();
});
