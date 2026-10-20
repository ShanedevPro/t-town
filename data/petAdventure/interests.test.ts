import { petInterestScore } from './interests';

test.each(['Visit the cafe', 'Visit a café', '去咖啡馆看看'])(
  '%s offers the requested venue',
  (instruction) => {
    expect(petInterestScore('cafe', instruction, 'curious reader')).toBe(3);
    expect(petInterestScore('bookshop', instruction, 'curious reader')).toBe(0.5);
  },
);
test('empty preferences do not select an arbitrary venue', () => {
  expect(petInterestScore('cafe', '', '')).toBe(0);
});

describe.each([undefined, 'pet-adventure-v3-homecoming', 'pet-adventure-v4-postcards'])(
  'gaming cafe requests in %s content', (version) => {
    test.each(['Visit the PC cafe', 'Visit a PC café', 'Go to an internet cafe', 'Try a PC-cafe', '去网咖看看'])(
      '%s prefers gaming without manufacturing a coffee preference', (instruction) => {
        expect(petInterestScore('arcade', instruction, '', version)).toBe(3);
        expect(petInterestScore('cafe', instruction, '', version)).toBe(0);
      },
    );
    test('separate coffee instructions and personality preferences still count', () => {
      expect(petInterestScore('cafe', 'Visit the PC cafe then get coffee', '', version)).toBe(3);
      expect(petInterestScore('cafe', '', 'Enjoys PC cafés', version)).toBe(0);
      expect(petInterestScore('arcade', '', 'Enjoys PC cafés', version)).toBe(0.5);
    });
  },
);
