export const SOCIAL_TAG_LIMIT = 3;
export const SOCIAL_TAG_LENGTH = 24;
const CUSTOM_PREFIX = 'custom:';

export const socialTagLabels: Record<string, { zh: string; en: string }> = {
  badminton: { zh: '羽毛球', en: 'Badminton' },
  basketball: { zh: '篮球', en: 'Basketball' },
  running: { zh: '跑步', en: 'Running' },
  food: { zh: '约饭', en: 'Food' },
  travel: { zh: '旅行', en: 'Travel' },
  gaming: { zh: '游戏', en: 'Gaming' },
  board_games: { zh: '桌游', en: 'Board games' },
  music: { zh: '音乐', en: 'Music' },
  exhibition: { zh: '看展', en: 'Exhibitions' },
  job_hunting: { zh: '秋招', en: 'Job hunting' },
  interview: { zh: '面试', en: 'Interviews' },
  postgraduate: { zh: '考研', en: 'Grad entrance exams' },
  study: { zh: '自习', en: 'Study' },
  freshman: { zh: '新生', en: 'New students' },
  same_major: { zh: '同专业', en: 'Same major' },
  hometown: { zh: '同乡', en: 'Same hometown' },
  sports: { zh: '运动', en: 'Sports' },
  arts: { zh: '艺术', en: 'Arts' },
  project: { zh: '项目', en: 'Projects' },
  contest: { zh: '竞赛', en: 'Competitions' },
  freshmen: { zh: '新生', en: 'New students' },
};

export const socialPresetTags = Object.keys(socialTagLabels).slice(0, 16);

export function socialTagLabel(tag: string, language: string) {
  if (tag.startsWith(CUSTOM_PREFIX)) return tag.slice(CUSTOM_PREFIX.length);
  return socialTagLabels[tag]?.[language.startsWith('en') ? 'en' : 'zh'] ?? tag;
}

export function customSocialTag(input: string) {
  return (
    CUSTOM_PREFIX +
    input
      .trim()
      .replace(/^[#＃]+\s*/, '')
      .replace(/\s+/g, ' ')
      .normalize('NFC')
  );
}

export class SocialTagError extends Error {
  constructor(public code: 'empty' | 'length' | 'limit') {
    super(`socialTags.${code}`);
  }
}

export function normalizeSocialTags(values: string[]) {
  const result: string[] = [];
  const seen = new Set<string>();
  for (const value of values) {
    const trimmed = value.trim();
    const tag = Object.prototype.hasOwnProperty.call(socialTagLabels, trimmed)
      ? trimmed
      : customSocialTag(
          trimmed.startsWith(CUSTOM_PREFIX) ? trimmed.slice(CUSTOM_PREFIX.length) : trimmed,
        );
    const label = socialTagLabel(tag, 'en');
    if (!label || /[\p{Cc}]/u.test(label)) throw new SocialTagError('empty');
    if ([...label].length > SOCIAL_TAG_LENGTH) throw new SocialTagError('length');
    // Match either preset translation as well as case-insensitive custom text.
    const aliases = [tag, socialTagLabel(tag, 'zh'), label].map((item) => item.toLowerCase());
    if (aliases.some((item) => seen.has(item))) continue;
    aliases.forEach((item) => seen.add(item));
    result.push(tag);
  }
  if (result.length > SOCIAL_TAG_LIMIT) throw new SocialTagError('limit');
  return result;
}
