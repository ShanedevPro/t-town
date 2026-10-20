import { toCampusIssueView } from './issueViews';

describe('campus issue public view', () => {
  const issue = {
    _id: 'issue:1',
    universityId: 'thu_town',
    title: 'Longer library hours',
    authorTokenIdentifier: 'clerk:user:1',
    authorPlayerId: 'p:1',
    sourceConversationId: 'private-session:1',
    sourceSessionId: 'private-session:2',
    hiddenAt: 1,
    hiddenBy: 'clerk:admin',
    hiddenReason: 'test',
    restoredAt: 2,
    restoredBy: 'clerk:admin',
  };

  test('marks ownership without exposing identity or private workflow identifiers', () => {
    const view = toCampusIssueView(issue, 'clerk:user:1');

    expect(view).toMatchObject({
      _id: 'issue:1',
      universityId: 'thu_town',
      title: 'Longer library hours',
      isMine: true,
    });
    expect(view).not.toHaveProperty('authorTokenIdentifier');
    expect(view).not.toHaveProperty('authorPlayerId');
    expect(view).not.toHaveProperty('sourceConversationId');
    expect(view).not.toHaveProperty('sourceSessionId');
    expect(view).not.toHaveProperty('hiddenBy');
    expect(view).not.toHaveProperty('restoredBy');
  });

  test('does not mark another student issue as owned', () => {
    expect(toCampusIssueView(issue, 'clerk:user:2').isMine).toBe(false);
  });
});
