export type ChatScrollPosition = { top: number; following: boolean };

type ChatMessageMoment = { author: string; authorName: string; createdAt: number };

export function getChatMessageLayout(current: ChatMessageMoment, previous?: ChatMessageMoment) {
  const gap = previous ? current.createdAt - previous.createdAt : Infinity;
  const sameDay =
    previous &&
    new Date(current.createdAt).toDateString() === new Date(previous.createdAt).toDateString();
  return {
    showTime: !sameDay || gap >= 15 * 60_000,
    continuation: Boolean(
      sameDay &&
        gap >= 0 &&
        gap < 5 * 60_000 &&
        previous?.author === current.author &&
        previous.authorName === current.authorName,
    ),
  };
}

export function formatChatTime(timestamp: number, language: 'en' | 'zh', now = Date.now()) {
  const date = new Date(timestamp);
  const locale = language === 'zh' ? 'zh-CN' : 'en-GB';
  const day =
    date.toDateString() === new Date(now).toDateString()
      ? language === 'zh'
        ? '今天'
        : 'Today'
      : date.toLocaleDateString(locale, {
          month: 'short',
          day: 'numeric',
          ...(date.getFullYear() !== new Date(now).getFullYear()
            ? ({ year: 'numeric' } as const)
            : {}),
        });
  return `${day} ${date.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit', hour12: false })}`;
}

export function isFollowingLatest(scroll: {
  scrollHeight: number;
  scrollTop: number;
  clientHeight: number;
}) {
  return scroll.scrollHeight - scroll.scrollTop - scroll.clientHeight < 48;
}

export function shouldSendChatOnEnter(event: {
  key: string;
  shiftKey: boolean;
  isComposing: boolean;
  keyCode?: number;
  desktop: boolean;
}) {
  return (
    event.desktop &&
    event.key === 'Enter' &&
    !event.shiftKey &&
    !event.isComposing &&
    event.keyCode !== 229
  );
}
