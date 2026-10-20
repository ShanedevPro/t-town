export const CHAT_STICKER_PACKS = [
  { id: 'panda', zh: '熊猫头', en: 'Panda memes', audience: 'residents' },
  { id: 'campus', zh: '日常贴纸', en: 'Everyday stickers', audience: 'everyone' },
] as const;

export const CHAT_STICKERS = [
  { id: 'break', pack: 'campus', zh: '摸鱼', en: 'Taking a break' },
  { id: 'celebrate', pack: 'campus', zh: '撒花', en: 'Celebrating' },
  { id: 'shocked', pack: 'campus', zh: '震惊', en: 'Surprised' },
  { id: 'speechless', pack: 'campus', zh: '无语', en: 'Speechless' },
  { id: 'roger', pack: 'campus', zh: '收到', en: 'Got it' },
  { id: 'hug', pack: 'campus', zh: '抱抱', en: 'A comforting hug' },
  { id: 'broke', pack: 'campus', zh: '钱包空了', en: 'Empty wallet' },
  { id: 'sleep', pack: 'campus', zh: '先睡了', en: 'Off to sleep' },
  {
    id: 'panda-no-comment',
    pack: 'panda',
    zh: '不做评价',
    en: 'No comment',
    cue: 'amused embarrassment or awkward judgment',
  },
  { id: 'panda-huh', pack: 'panda', zh: '哈？', en: 'Huh?', cue: 'surprise or confusion' },
  {
    id: 'panda-you-better',
    pack: 'panda',
    zh: '你最好是',
    en: "You'd better be",
    cue: 'playful suspicion of a bold claim',
  },
  {
    id: 'panda-keep-making-up',
    pack: 'panda',
    zh: '你继续编',
    en: 'Keep making it up',
    cue: 'disbelief at an exaggerated story',
  },
  {
    id: 'panda-offended',
    pack: 'panda',
    zh: '有被冒犯到',
    en: "I'm offended",
    cue: 'mock offense during friendly teasing',
  },
  {
    id: 'panda-thats-it',
    pack: 'panda',
    zh: '就这？',
    en: "That's it?",
    cue: 'friendly competitive provocation',
  },
  {
    id: 'panda-cant-hold',
    pack: 'panda',
    zh: '绷不住了',
    en: "Can't hold it in",
    cue: 'uncontrollable laughter at something funny',
  },
  {
    id: 'panda-no-problem',
    pack: 'panda',
    zh: '问题不大',
    en: 'No big deal',
    cue: 'pretending a small setback is fine',
  },
  {
    id: 'panda-mercy',
    pack: 'panda',
    zh: '已老实，求放过',
    en: 'I surrender, have mercy',
    cue: 'conceding after friendly teasing or getting caught out',
  },
  {
    id: 'panda-lie-down',
    pack: 'panda',
    zh: '我直接躺下',
    en: "I'm lying down",
    cue: 'giving up or feeling exhausted',
  },
  {
    id: 'panda-fine-fine',
    pack: 'panda',
    zh: '好好好',
    en: 'Fine, fine, fine',
    cue: 'reluctant or ironic agreement',
  },
  {
    id: 'panda-peek',
    pack: 'panda',
    zh: '偷偷观察',
    en: 'Quietly watching',
    cue: 'quiet curiosity or watching a situation unfold',
  },
] as const;

export type ChatStickerId = (typeof CHAT_STICKERS)[number]['id'];
export function getChatSticker(id: unknown) {
  return CHAT_STICKERS.find((sticker) => sticker.id === id);
}
export function validateChatSticker(id: unknown): ChatStickerId | undefined {
  if (id === undefined || id === null) return undefined;
  const sticker = getChatSticker(id);
  if (!sticker) throw new Error('Invalid response: unknown sticker.');
  return sticker.id;
}

export function canStudentSendChatSticker(id: unknown) {
  const sticker = getChatSticker(id);
  return Boolean(
    sticker && CHAT_STICKER_PACKS.find((pack) => pack.id === sticker.pack)?.audience === 'everyone',
  );
}

export function validateStudentChatSticker(id: unknown): ChatStickerId | undefined {
  const stickerId = validateChatSticker(id);
  if (stickerId && !canStudentSendChatSticker(stickerId))
    throw new Error('This sticker is reserved for town residents.');
  return stickerId;
}

export const STUDENT_CHAT_STICKER_PACKS = CHAT_STICKER_PACKS.filter(
  (pack) => pack.audience === 'everyone',
);
export const STUDENT_CHAT_STICKERS = CHAT_STICKERS.filter((sticker) =>
  canStudentSendChatSticker(sticker.id),
);
export function stickerMeaning(id: unknown) {
  const sticker = getChatSticker(id);
  return sticker ? `[Sticker: ${sticker.en} / ${sticker.zh}]` : '';
}

export function chatMessageContent(text: string, stickerId?: string) {
  const meaning = stickerMeaning(stickerId);
  return !meaning || text === meaning ? text : `${text} ${meaning}`;
}

export function chatStickerCatalogPrompt() {
  return (
    'Sticker catalog: ' +
    CHAT_STICKERS.map(
      (item) => item.id + '=' + stickerMeaning(item.id) + ('cue' in item ? ' — ' + item.cue : ''),
    ).join('; ') +
    '.'
  );
}
