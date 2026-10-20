import {
  clearLocalCampusHandoffState,
  clearPublicVisitorCampusId,
  clearPublicVisitorHandoffState,
  consumePublicVisitorIntent,
  readPublicVisitorCampusId,
  readPublicVisitorIntent,
  savePublicVisitorBetaApplicationIntent,
  savePublicVisitorCampusId,
} from './localCampusState';

function memoryStorage(initial: Record<string, string>): Storage {
  const values = new Map(Object.entries(initial));
  return {
    get length() {
      return values.size;
    },
    clear: () => values.clear(),
    getItem: (key) => values.get(key) ?? null,
    key: (index) => [...values.keys()][index] ?? null,
    removeItem: (key) => values.delete(key),
    setItem: (key, value) => values.set(key, value),
  };
}

describe('local campus handoff cleanup', () => {
  test('removes only transient T-Town session state', () => {
    const storage = memoryStorage({
      'ttown:npc-chat-draft:session-1': 'draft',
      'ttown:entry-handoff': 'handoff',
      'other-app': 'keep',
    });

    clearLocalCampusHandoffState(storage);

    expect(storage.getItem('ttown:npc-chat-draft:session-1')).toBeNull();
    expect(storage.getItem('ttown:entry-handoff')).toBeNull();
    expect(storage.getItem('other-app')).toBe('keep');
  });

  test('persists only the allowlisted THU public Visitor campus', () => {
      const campusId = 'thu_town' as const;
      const storage = memoryStorage({});

      expect(savePublicVisitorCampusId(campusId, storage)).toBe(true);
      expect(readPublicVisitorCampusId(storage)).toBe(campusId);
      expect([...Array(storage.length)].map((_, index) => storage.key(index))).toEqual([
        'ttown:public-visitor-campus:v1',
      ]);

      clearPublicVisitorCampusId(storage);
      expect(readPublicVisitorCampusId(storage)).toBeNull();
  });

  test('removes a cached PKU public Visitor campus after PKU closes', () => {
    const storage = memoryStorage({ 'ttown:public-visitor-campus:v1': 'pku_town' });

    expect(readPublicVisitorCampusId(storage)).toBeNull();
    expect(storage.length).toBe(0);
  });

  test('rejects and removes a non-allowlisted public Visitor campus', () => {
    const storage = memoryStorage({
      'ttown:public-visitor-campus:v1': 'https://example.com/redirect',
    });

    expect(readPublicVisitorCampusId(storage)).toBeNull();
    expect(storage.length).toBe(0);
  });

  test('round-trips and consumes the exact beta-application intent once', () => {
    const storage = memoryStorage({});

    expect(savePublicVisitorBetaApplicationIntent('thu_town', storage)).toBe(true);
    expect(readPublicVisitorIntent(storage)).toEqual({
      campusId: 'thu_town',
      next: 'beta_application',
    });
    expect(consumePublicVisitorIntent(storage)).toEqual({
      campusId: 'thu_town',
      next: 'beta_application',
    });
    expect(consumePublicVisitorIntent(storage)).toBeNull();
  });

  test.each([
    '{"campusId":"thu_town","next":"https://example.com"}',
    '{"campusId":"other_town","next":"beta_application"}',
    '{"campusId":"thu_town","next":"beta_application","redirect":"/admin"}',
    '[]',
    'not-json',
  ])('rejects and removes malformed public Visitor intent %s', (value) => {
    const storage = memoryStorage({ 'ttown:public-visitor-intent:v1': value });

    expect(readPublicVisitorIntent(storage)).toBeNull();
    expect(storage.length).toBe(0);
  });

  test('clears public Visitor state without touching unrelated session data', () => {
    const storage = memoryStorage({
      'ttown:public-visitor-campus:v1': 'pku_town',
      'ttown:public-visitor-intent:v1': JSON.stringify({
        campusId: 'pku_town',
        next: 'beta_application',
      }),
      'other-app': 'keep',
    });

    clearPublicVisitorHandoffState(storage);

    expect(readPublicVisitorCampusId(storage)).toBeNull();
    expect(readPublicVisitorIntent(storage)).toBeNull();
    expect(storage.getItem('other-app')).toBe('keep');
  });
});
