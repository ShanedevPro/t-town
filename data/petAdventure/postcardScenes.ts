import { deterministicUnit, POSTCARD_CONTENT_VERSION, type PetVenueId } from './game';
import type { PetOpportunity } from './opportunities';

export const POSTCARD_RACCOON = 'npc:wudaokou:gray-raccoon-orange-vest';
type Scene = {
  venue: PetVenueId;
  actions: readonly string[];
  en: string;
  zh: string;
  special?: boolean;
  mishap?: boolean;
  npc?: boolean;
  nightOnly?: boolean;
};
export const POSTCARD_SCENES = {
  'cafe-window-rest': {
    venue: 'cafe',
    actions: ['rest_in_cafe_corner', 'activity:wdk-solo-window-photo'],
    nightOnly: true,
    en: 'I rested alone by the café window and watched the street lights.',
    zh: '我独自在咖啡馆窗边歇了一会儿，看看街上的灯光。',
  },
  'nightclub-dance': {
    venue: 'music_stage',
    actions: [
      'try_rhythm_pattern',
      'activity:wdk-glow-bracelet',
      'activity:wdk-dance-reflective-sticker',
      'activity:wdk-dj-sticker',
    ],
    en: 'I tried a few dance steps under the nightclub lights.',
    zh: '我在夜店灯光下试着跳了几个舞步。',
  },
  'internet-cafe-game': {
    venue: 'arcade',
    actions: [
      'try_arcade_challenge',
      'activity:wdk-paper-crown',
      'activity:wdk-plush-keychain',
      'activity:wdk-boardgame-role-card',
    ],
    en: 'I played a solo racing game on a computer at the internet café.',
    zh: '我在网吧电脑上玩了一局单人赛车游戏。',
  },
  'bookshop-reading': {
    venue: 'bookshop',
    actions: ['read_in_quiet_corner', 'browse_bookshop_shelves', 'activity:wdk-old-bookmark'],
    en: 'I found a quiet spot in the bookshop and read for a while.',
    zh: '我在书店找了个安静角落，读了一会儿书。',
  },
  'night-market-stall-rest': {
    venue: 'night_market',
    actions: ['rest_by_warm_stall'],
    nightOnly: true,
    en: 'I took a quiet break beside a warmly lit night-market stall.',
    zh: '我在夜市亮着暖灯的摊位旁，安静歇了一会儿。',
  },
  'ai-community-idea-sketch': {
    venue: 'ai_community',
    actions: ['sketch_idea_napkin', 'activity:wdk-idea-napkin'],
    en: 'I sat down in the AI community and sketched a small idea on paper.',
    zh: '我在 AI 社区坐下来，把一个小点子画在纸上。',
  },
  'nightclub-argument': {
    venue: 'music_stage',
    actions: ['try_rhythm_pattern'],
    special: true,
    mishap: true,
    npc: true,
    en: 'I bumped shoulders with a gray raccoon in an orange vest at the nightclub. We had a brief, awkward argument.',
    zh: '我在夜店和穿橙色背心的灰浣熊撞了肩，尴尬地争了几句。',
  },
  'cafe-spill': {
    venue: 'cafe',
    actions: ['name_new_cafe_drink'],
    special: true,
    mishap: true,
    en: 'While trying a café drink, I accidentally knocked the cup over. What a clumsy moment!',
    zh: '试喝咖啡馆的饮品时，我不小心碰倒了杯子。真是有点笨手笨脚！',
  },
  'internet-cafe-crash': {
    venue: 'arcade',
    actions: ['try_arcade_challenge'],
    special: true,
    mishap: true,
    en: 'The internet café computer crashed during my game. I stared at the screen in disbelief.',
    zh: '玩到一半，网吧电脑突然崩溃了。我盯着屏幕，一时没反应过来。',
  },
  'internet-cafe-game-loss': {
    venue: 'arcade',
    actions: ['try_arcade_challenge'],
    special: true,
    mishap: true,
    en: 'I lost a round of the computer racing game. I felt disappointed, but it was only a game.',
    zh: '电脑赛车这一局我输了。有点失落，不过也只是一场游戏嘛。',
  },
  'night-market-sold-out': {
    venue: 'night_market',
    actions: ['taste_small_sample'],
    special: true,
    mishap: true,
    en: 'The snack I wanted at the night-market stall was sold out. I left disappointed, without spending any coins.',
    zh: '夜市摊位上想吃的小点心卖完了。我有点失落地离开，没有花金币。',
  },
  'bookshop-unexpected-book': {
    venue: 'bookshop',
    actions: ['read_in_quiet_corner', 'browse_bookshop_shelves'],
    special: true,
    en: 'A book in the shop caught me by surprise. I stayed to read its intriguing pages, then left it in the shop.',
    zh: '书店里一本意想不到的书吸引了我。我忍不住多读了几页，读完把书留在店里。',
  },
  'nightclub-making-peace': {
    venue: 'music_stage',
    actions: ['postcard:nightclub-making-peace'],
    special: true,
    npc: true,
    en: 'I met the gray raccoon in the orange vest again at the nightclub. We apologized for our earlier argument and shook paws.',
    zh: '我在夜店又见到那只穿橙色背心的灰浣熊。我们为先前的争执道了歉，握了握爪。',
  },
  'ai-community-friendly-help': {
    venue: 'ai_community',
    actions: ['sketch_idea_napkin'],
    special: true,
    npc: true,
    en: 'A gray raccoon in an orange vest helped me think through my paper sketch at the AI community. I felt grateful.',
    zh: 'AI 社区里，穿橙色背心的灰浣熊帮我理了理纸上的点子。我很感谢它。',
  },
  'cafe-peaceful-pause': {
    venue: 'cafe',
    actions: ['rest_in_cafe_corner'],
    special: true,
    en: 'I sank into a café armchair, holding a warm mug in both paws, and closed my eyes for a peaceful pause.',
    zh: '我窝在咖啡馆扶手椅里，双爪捧着暖杯，闭上眼安静歇了一会儿。',
  },
} as const satisfies Record<string, Scene>;
export type PostcardSceneKey = keyof typeof POSTCARD_SCENES;
export const sceneDefinition = (key?: string): Scene | undefined =>
  key && Object.prototype.hasOwnProperty.call(POSTCARD_SCENES, key)
    ? POSTCARD_SCENES[key as PostcardSceneKey]
    : undefined;
export const isPostcardContent = (version?: string) => version === POSTCARD_CONTENT_VERSION;
export const POSTCARD_ORDINARY_ACTIONS = new Set<string>(
  Object.values(POSTCARD_SCENES)
    .flatMap((scene) => [...scene.actions])
    .filter((id) => !id.startsWith('activity:')),
);
export const RECONCILE_ACTION = 'postcard:nightclub-making-peace';

type PastScene = { sceneKey?: string; smallMishap?: boolean };
export function canMakePeace(history: readonly PastScene[]) {
  return (
    history.some((e) => e.sceneKey === 'nightclub-argument') &&
    !history.some((e) => e.sceneKey === 'nightclub-making-peace')
  );
}

/** Outcomes are resolved only after the model selects a normal legal activity. */
export function resolvePostcardActivity(
  selected: PetOpportunity,
  input: {
    contentVersion: string;
    seed: string;
    step: number;
    history: readonly PastScene[];
    safeFallback?: boolean;
  },
): PetOpportunity {
  if (!isPostcardContent(input.contentVersion)) return selected;
  let key: PostcardSceneKey | undefined;
  const basic: Record<string, PostcardSceneKey> = {
    rest_in_cafe_corner: 'cafe-window-rest',
    try_rhythm_pattern: 'nightclub-dance',
    try_arcade_challenge: 'internet-cafe-game',
    read_in_quiet_corner: 'bookshop-reading',
    browse_bookshop_shelves: 'bookshop-reading',
    rest_by_warm_stall: 'night-market-stall-rest',
    sketch_idea_napkin: 'ai-community-idea-sketch',
  };
  key = basic[selected.id];
  if (selected.id === RECONCILE_ACTION && canMakePeace(input.history))
    key = 'nightclub-making-peace';
  const ordinary =
    !selected.storyId && !selected.guaranteedItem && !selected.items.length && !selected.coinReward;
  if (!ordinary) {
    // These exact reward activities were approved in the source art manifest.
    // Attach metadata only: never rewrite their facts, rewards, or outcome.
    const compatible = Object.entries(POSTCARD_SCENES).find(
      ([, definition]) =>
        !('special' in definition) &&
        (definition.actions as readonly string[]).includes(selected.id),
    );
    return compatible && selected.id.startsWith('activity:') && selected.outcome === 'success'
      ? { ...selected, sceneKey: compatible[0] as PostcardSceneKey }
      : selected;
  }
  const mishapEligible = [
    'try_rhythm_pattern',
    'name_new_cafe_drink',
    'try_arcade_challenge',
    'taste_small_sample',
  ].includes(selected.id);
  if (
    mishapEligible &&
    !input.safeFallback &&
    !input.history.some((e) => e.smallMishap || sceneDefinition(e.sceneKey)?.mishap) &&
    deterministicUnit(input.seed, 'postcard:mishap-budget') < 0.3
  ) {
    key =
      selected.id === 'try_rhythm_pattern'
        ? 'nightclub-argument'
        : selected.id === 'name_new_cafe_drink'
          ? 'cafe-spill'
          : selected.id === 'taste_small_sample'
            ? 'night-market-sold-out'
            : deterministicUnit(input.seed, `postcard:computer:${input.step}`) < 0.5
              ? 'internet-cafe-crash'
              : 'internet-cafe-game-loss';
  } else if (
    deterministicUnit(input.seed, `postcard:variant:${input.step}:${selected.id}`) < 0.25
  ) {
    if (selected.id === 'rest_in_cafe_corner') key = 'cafe-peaceful-pause';
    if (['read_in_quiet_corner', 'browse_bookshop_shelves'].includes(selected.id))
      key = 'bookshop-unexpected-book';
    if (selected.id === 'sketch_idea_napkin' && !input.safeFallback)
      key = 'ai-community-friendly-help';
  }
  const scene = sceneDefinition(key);
  if (!scene) return selected;
  return {
    ...selected,
    sceneKey: key,
    smallMishap: !!scene.mishap,
    description: scene.en,
    descriptionZh: scene.zh,
    moodDelta: scene.mishap ? -3 : selected.moodDelta,
    coinCost: key === 'night-market-sold-out' ? 0 : selected.coinCost,
    outcome: scene.mishap ? 'failed' : 'success',
    participants: scene.npc ? [POSTCARD_RACCOON] : [],
  };
}
