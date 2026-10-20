import {
  formatChatTime,
  getChatMessageLayout,
  isFollowingLatest,
  shouldSendChatOnEnter,
} from './chatInteraction';

describe('chat reading and keyboard behavior', () => {
  test('keeps a reader in older history, but follows messages near the bottom', () => {
    expect(isFollowingLatest({ scrollHeight: 1600, clientHeight: 500, scrollTop: 450 })).toBe(
      false,
    );
    expect(isFollowingLatest({ scrollHeight: 1600, clientHeight: 500, scrollTop: 1070 })).toBe(
      true,
    );
    expect(isFollowingLatest({ scrollHeight: 300, clientHeight: 500, scrollTop: 0 })).toBe(true);
  });
  test('sends desktop Enter without consuming IME confirmation, line breaks or mobile Return', () => {
    const enter = { key: 'Enter', shiftKey: false, isComposing: false, desktop: true };
    expect(shouldSendChatOnEnter(enter)).toBe(true);
    expect(shouldSendChatOnEnter({ ...enter, shiftKey: true })).toBe(false);
    expect(shouldSendChatOnEnter({ ...enter, isComposing: true })).toBe(false);
    expect(shouldSendChatOnEnter({ ...enter, keyCode: 229 })).toBe(false);
    expect(shouldSendChatOnEnter({ ...enter, desktop: false })).toBe(false);
    expect(shouldSendChatOnEnter({ ...enter, key: 'a' })).toBe(false);
  });
});

describe('message grouping', () => {
  const first = {
    author: 'npc',
    authorName: 'Tessa',
    createdAt: new Date(2026, 8, 7, 12).getTime(),
  };
  test('groups nearby messages only from the same person', () => {
    expect(getChatMessageLayout(first)).toEqual({ continuation: false, showTime: true });
    expect(getChatMessageLayout({ ...first, createdAt: first.createdAt + 60_000 }, first)).toEqual({
      continuation: true,
      showTime: false,
    });
    expect(getChatMessageLayout({ ...first, author: 'student' }, first).continuation).toBe(false);
    expect(getChatMessageLayout({ ...first, authorName: 'Theo' }, first).continuation).toBe(false);
    expect(
      getChatMessageLayout({ ...first, createdAt: first.createdAt + 5 * 60_000 }, first)
        .continuation,
    ).toBe(false);
  });
  test('adds time markers after pauses and across midnight', () => {
    expect(
      getChatMessageLayout({ ...first, createdAt: first.createdAt + 15 * 60_000 }, first).showTime,
    ).toBe(true);
    const midnight = new Date(2026, 8, 8).getTime();
    expect(
      getChatMessageLayout(
        { ...first, createdAt: midnight },
        { ...first, createdAt: midnight - 30_000 },
      ),
    ).toEqual({ continuation: false, showTime: true });
  });
  test('formats today and older dates in the interface language', () => {
    expect(formatChatTime(first.createdAt, 'en', first.createdAt)).toBe('Today 12:00');
    expect(formatChatTime(first.createdAt, 'zh', first.createdAt)).toBe('今天 12:00');
    expect(formatChatTime(first.createdAt, 'en', first.createdAt + 86400_000)).toContain('7 Sept');
  });
});
