import {
  createChatRequestId,
  readStoredChatDraft,
  removeStoredChatDraft,
  writeStoredChatDraft,
} from './chatDraft';

describe('private chat draft persistence', () => {
  const key = 'ttown:test-chat-draft';
  const storedValues = new Map<string, string>();
  const sessionStorage = {
    get length() {
      return storedValues.size;
    },
    clear() {
      storedValues.clear();
    },
    getItem(storageKey: string) {
      return storedValues.get(storageKey) ?? null;
    },
    key(index: number) {
      return [...storedValues.keys()][index] ?? null;
    },
    removeItem(storageKey: string) {
      storedValues.delete(storageKey);
    },
    setItem(storageKey: string, value: string) {
      storedValues.set(storageKey, value);
    },
  } satisfies Storage;

  beforeAll(() => {
    Object.defineProperty(globalThis, 'window', {
      configurable: true,
      value: { sessionStorage },
    });
  });

  afterEach(() => {
    sessionStorage.clear();
  });

  afterAll(() => {
    Reflect.deleteProperty(globalThis, 'window');
  });

  test('keeps the same request ID with a failed message draft', () => {
    writeStoredChatDraft(key, { text: 'Please improve the library.', requestId: 'request-1' });

    expect(readStoredChatDraft(key)).toEqual({
      text: 'Please improve the library.',
      requestId: 'request-1',
    });
  });

  test('clears the persisted draft only after completion', () => {
    writeStoredChatDraft(key, { text: 'Hello', requestId: 'request-2' });
    removeStoredChatDraft(key);

    expect(readStoredChatDraft(key)).toEqual({ text: '', requestId: null });
  });

  test('creates bounded non-empty request IDs', () => {
    const requestId = createChatRequestId();
    expect(requestId.length).toBeGreaterThan(0);
    expect(requestId.length).toBeLessThanOrEqual(128);
  });

  test('removes a formerly available resident meme from a saved student draft', () => {
    writeStoredChatDraft(key, {
      text: 'Keep my unfinished message.',
      requestId: 'old-panda-request',
      stickerId: 'panda-no-comment',
    });
    expect(readStoredChatDraft(key)).toEqual({
      text: 'Keep my unfinished message.',
      requestId: null,
    });
  });

  test('keeps an everyday sticker in a saved student draft', () => {
    writeStoredChatDraft(key, { text: '', requestId: 'hug-request', stickerId: 'hug' });
    expect(readStoredChatDraft(key)).toEqual({
      text: '',
      requestId: 'hug-request',
      stickerId: 'hug',
    });
  });
});
