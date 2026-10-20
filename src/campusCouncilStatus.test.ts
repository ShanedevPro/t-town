import {
  getCampusCouncilDateKey,
  getCouncilRunState,
  isCouncilCompletedToday,
} from './campusCouncilStatus';

describe('campus council status helpers', () => {
  const now = new Date('2026-05-06T16:00:00.000Z');

  test('uses UTC+8 date keys to match backend council date keys', () => {
    expect(getCampusCouncilDateKey(now)).toBe('2026-05-07');
  });

  test('detects a completed council for today across the UTC+8 day boundary', () => {
    expect(
      isCouncilCompletedToday(
        {
          council: {
            dateKey: '2026-05-07',
            status: 'completed',
          },
        },
        now,
      ),
    ).toBe(true);
  });

  test('does not treat yesterday completed council as blocking today', () => {
    expect(
      isCouncilCompletedToday(
        {
          council: {
            dateKey: '2026-05-06',
            status: 'completed',
          },
        },
        now,
      ),
    ).toBe(false);
  });

  test('disables council run after today council completed and explains waiting issues', () => {
    expect(
      getCouncilRunState({
        hasCurrentProfile: true,
        hasHumanPlayer: true,
        latestCouncil: {
          council: {
            dateKey: '2026-05-07',
            status: 'completed',
          },
        },
        now,
        running: false,
      }),
    ).toEqual({
      canRunCouncil: false,
      completedToday: true,
      buttonLabel: 'Council Completed Today',
      notice: 'Today’s council is complete. New active issues will be reviewed in the next council.',
    });
  });

  test('allows council run when the player is in town and today has no completed council', () => {
    expect(
      getCouncilRunState({
        hasCurrentProfile: true,
        hasHumanPlayer: true,
        latestCouncil: null,
        now,
        running: false,
      }),
    ).toEqual({
      canRunCouncil: true,
      completedToday: false,
      buttonLabel: 'Convene Council',
      notice: null,
    });
  });
});
