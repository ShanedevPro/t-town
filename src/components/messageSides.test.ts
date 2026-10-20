import { getMessageSide } from './messageSides';

describe('message side assignment', () => {
  test('keeps the human player on the right', () => {
    const participants = ['p:agent', 'p:human'];

    expect(getMessageSide('p:human', participants, 'p:human')).toBe('right');
    expect(getMessageSide('p:agent', participants, 'p:human')).toBe('left');
  });

  test('uses stable participant order when no human player is present', () => {
    const participants = ['p:first', 'p:second'];

    expect(getMessageSide('p:first', participants)).toBe('left');
    expect(getMessageSide('p:second', participants)).toBe('right');
  });

  test('defaults unknown authors to the left side', () => {
    expect(getMessageSide('p:unknown', ['p:first', 'p:second'])).toBe('left');
  });
});
