import { deterministicUnit, POSTCARD_CONTENT_VERSION, type PetVenueId } from './game';

export const HOMECOMING_CONTENT_VERSION = 'pet-adventure-v3-homecoming';
export const isHomecomingContent = (version?: string) =>
  version === HOMECOMING_CONTENT_VERSION || version === POSTCARD_CONTENT_VERSION;

// Stable IDs keep existing map anchors and historical records intact.
export const NEW_ACTIVITY_COPY: Record<string, readonly [string, string]> = {
  'stamped-entry-ticket': ['Listened to a DJ set at the nightclub.', '在夜店听了一段 DJ 混音。'],
  'dj-sticker': [
    'Tried following the DJ’s rhythm on the dance floor.',
    '在夜店舞池试着跟上 DJ 的节奏。',
  ],
  'sealed-earplugs': [
    'Visited the nightclub’s hearing-protection desk.',
    '到夜店的听力保护服务台了解护耳用品。',
  ],
  'volunteer-sticker': [
    'Helped arrange seats in the nightclub lounge.',
    '帮夜店休息区摆好了椅子。',
  ],
  'rhythm-scorecard': [
    'Played a computer rhythm game with headphones at the internet cafe.',
    '戴着耳机，在网吧玩了一局电脑音游。',
  ],
  'plush-keychain': [
    'Finished a solo matching game on a cafe computer.',
    '在网吧电脑上独自完成了一局配对游戏。',
  ],
  'boardgame-role-card': [
    'Played a digital board game against the computer.',
    '在网吧玩了一局人机数字桌游。',
  ],
  'paper-crown': [
    'Finished a solo computer-game challenge at the internet cafe.',
    '在网吧完成了一局单人电脑游戏挑战。',
  ],
  listen_to_rehearsal: ['Listened to a DJ set at the nightclub.', '在夜店听了一段 DJ 混音。'],
  rest_between_songs: [
    'Rested in the nightclub lounge away from the dance floor.',
    '离开舞池，在夜店休息区歇了一会儿。',
  ],
  try_rhythm_pattern: [
    'Tried a few dance steps under the club lights.',
    '在夜店灯光下试了几个舞步。',
  ],
  study_dj_setlist: ['Looked through the nightclub DJ’s set list.', '看了看夜店 DJ 的歌单。'],
  help_music_stage_setup: ['Helped arrange the nightclub lounge.', '帮忙整理了夜店休息区。'],
  cheer_for_performers: ['Clapped along to the DJ’s beat.', '跟着 DJ 的节拍拍了拍手。'],
  inspect_retro_cabinets: [
    'Explored the internet cafe’s computer setups.',
    '看了看网吧的电脑设备。',
  ],
  watch_high_scores: [
    'Took a screen break in the internet cafe lounge.',
    '在网吧休息区歇眼睛，休息了一会儿。',
  ],
  try_arcade_challenge: ['Tried a solo computer-game challenge.', '在网吧挑战了一局单人电脑游戏。'],
  play_quiet_puzzle: [
    'Played a quiet puzzle game on a cafe computer.',
    '在网吧电脑上安静玩了一局益智游戏。',
  ],
  help_test_arcade_machine: [
    'Helped the internet cafe owner test a repaired keyboard.',
    '帮网吧店主测试了修好的键盘。',
  ],
  report_arcade_notes: [
    'Shared computer-testing notes with the internet cafe owner.',
    '把电脑测试笔记交给了网吧店主。',
  ],
  'story:music:1': [
    'Listened to a full DJ set and asked the DJ about its tracks.',
    '听完一段 DJ 混音，向 DJ 询问曲目。',
  ],
  'story:music:2': [
    'Returned with the remembered setlist and practised a new rhythm with the DJ.',
    '带着记住的歌单回访，和 DJ 一起练习新节奏。',
  ],
  'story:music:3': [
    'Joined the last dance-floor session and received the DJ’s commemorative record.',
    '参加最后一段舞池活动，获赠 DJ 的纪念唱片。',
  ],
};

// Old themed souvenirs remain owned/readable, but no longer fabricate obsolete activities.
export const LEGACY_ONLY_ACTIVITY_ITEMS = new Set([
  'band-badge',
  'concert-leaflet',
  'curtain-paper-flower',
  'arcade-ticket',
  'souvenir-arcade-token',
  'karaoke-songlist',
  'billiards-scorecard',
  'team-photo',
  'offkey-receipt',
]);

// Conditional on a real, consenting, overlapping pair. Not a guarantee of another player.
export const PET_ENCOUNTER_CHANCE: Record<PetVenueId, number> = {
  music_stage: 0.85,
  arcade: 0.5,
  night_market: 0.4,
  cafe: 0.3,
  ai_community: 0.4,
  bookshop: 0.2,
};
export function passesPetEncounterRoll(venue: PetVenueId, eventA: string, eventB: string) {
  const pair = [eventA, eventB].sort().join(':');
  return deterministicUnit('pet-encounter-v3', pair) < PET_ENCOUNTER_CHANCE[venue];
}

type Moment = {
  _id: string;
  venue: PetVenueId;
  actionId: string;
  description?: string;
  descriptionZh?: string;
  grantedItemIds: readonly string[];
  storyId?: string;
};
export function homecomingHighlight<T extends Moment>(events: readonly T[]): T | undefined {
  return [...events].sort(
    (a, b) =>
      Number(!!b.storyId) * 2 +
      Number(b.grantedItemIds.length > 0) -
      Number(!!a.storyId) * 2 -
      Number(a.grantedItemIds.length > 0),
  )[0];
}

export function fallbackHomecoming(
  events: readonly Moment[],
  language: 'en' | 'zh',
  eventId?: string,
) {
  const zh = language === 'zh';
  const highlight = events.find((event) => event._id === eventId) ?? homecomingHighlight(events);
  return {
    title: zh ? '我回来啦' : 'Back from Wudaokou',
    text: highlight
      ? (zh ? highlight.descriptionZh : highlight.description) ||
        (zh ? '这次旅程已经结束，我回家了。' : 'My trip is over and I am home.')
      : zh
        ? '我回来了。这次没有留下具体的活动记录。'
        : 'I am home. No activities were recorded on this trip.',
  };
}

/** Reject explicit time-of-day claims outside the actual trip, including accelerated QA. */
export function homecomingTimeIsGrounded(text: string, startedAt: number, dueAt: number) {
  const hours = new Set<number>();
  for (let time = startedAt; time <= Math.min(dueAt, startedAt + 24 * 3600_000); time += 60_000)
    hours.add(new Date(time + 8 * 3600_000).getUTCHours());
  const claims: [RegExp, (hour: number) => boolean][] = [
    [/午后|下午|afternoon/iu, (h) => h >= 12 && h < 18],
    [/清晨|早晨|早上|morning|dawn|sunrise/iu, (h) => h >= 4 && h < 12],
    [/傍晚|黄昏|sunset|dusk/iu, (h) => h >= 17 && h < 20],
  ];
  return claims.every(([pattern, matches]) => !pattern.test(text) || [...hours].some(matches));
}

export function validateHomecomingOutput(
  value: unknown,
  allowedEventIds: readonly string[],
  clock?: { startedAt: number; dueAt: number },
  requiredEventId?: string,
) {
  if (!value || typeof value !== 'object') return null;
  const v = value as Record<string, unknown>;
  const title = typeof v.title === 'string' ? v.title.trim() : '';
  const text = typeof v.text === 'string' ? v.text.trim() : '';
  if (clock && !homecomingTimeIsGrounded(title + text, clock.startedAt, clock.dueAt)) return null;
  if (
    !title ||
    !text ||
    Array.from(title).length > 60 ||
    Array.from(text).length > 360 ||
    /[<>]/u.test(title + text)
  )
    return null;
  if (
    !Array.isArray(v.eventIds) ||
    v.eventIds.some((id) => typeof id !== 'string' || !allowedEventIds.includes(id))
  )
    return null;
  if (allowedEventIds.length && !v.eventIds.length) return null;
  if (requiredEventId && !v.eventIds.includes(requiredEventId)) return null;
  return { title, text };
}
