import {
  getCampusEntryActionLabel,
  getFirstQuestText,
} from './newUserJourney';

describe('new user journey helpers', () => {
  test('returns Leave Campus when already playing', () => {
    expect(
      getCampusEntryActionLabel({ isPlaying: true, hasProfile: false }),
    ).toBe('Leave Campus');
    expect(
      getCampusEntryActionLabel({ isPlaying: true, hasProfile: true }),
    ).toBe('Leave Campus');
  });

  test('returns Create Student when not playing and no profile exists', () => {
    expect(
      getCampusEntryActionLabel({ isPlaying: false, hasProfile: false }),
    ).toBe('Create Student');
  });

  test('returns Enter Campus when not playing and profile exists', () => {
    expect(
      getCampusEntryActionLabel({ isPlaying: false, hasProfile: true }),
    ).toBe('Enter Campus');
  });

  test('returns Entering... while join convergence is in progress', () => {
    expect(
      getCampusEntryActionLabel({
        isPlaying: false,
        hasProfile: true,
        isJoining: true,
      }),
    ).toBe('Entering...');
  });

  test('returns the exact first quest copy', () => {
    expect(getFirstQuestText()).toEqual({
      title: 'First Quest: Talk to a campus leader',
      body: 'Click a campus leader to start a conversation.',
    });
  });
});
