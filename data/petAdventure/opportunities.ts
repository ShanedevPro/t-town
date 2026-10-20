import { PET_ITEM_BY_ID, GATED_PET_ITEM_IDS } from './catalog';
import { PET_EVENT_TEMPLATES, type PetEventAction } from './events';
import { deterministicUnit, type PetVenueId } from './game';
import { PET_ACTIVITY_FACTS } from './activities';
import { petActionSummary } from './copy';
import { isHomecomingContent, NEW_ACTIVITY_COPY, LEGACY_ONLY_ACTIVITY_ITEMS } from './homecoming';
import {
  isPostcardContent,
  POSTCARD_ORDINARY_ACTIONS,
  RECONCILE_ACTION,
  canMakePeace,
  POSTCARD_SCENES,
  type PostcardSceneKey,
} from './postcardScenes';

export type StoryId = 'music' | 'food' | 'night' | 'research';
export type Ability = 'knowledge' | 'charm' | 'creativity';
export type PetOpportunity = PetEventAction & {
  venue: PetVenueId;
  family: string;
  description: string;
  descriptionZh: string;
  items: string[];
  ability?: Ability;
  chapter?: number;
  guaranteedItem?: string;
  outcome?: 'success' | 'failed';
  participants?: string[];
  sceneKey?: PostcardSceneKey;
  smallMishap?: boolean;
};

// Explicit source bindings. Each selected activity is recorded independently;
// merely visiting its venue does not qualify for any of these souvenirs.
const bindings: readonly [string, PetVenueId, string, string?][] = [
  ['ramen-sticker', 'night_market', 'market_lantern_walk'],
  ['jianbing-keychain', 'night_market', 'market_hidden_menu'],
  ['korean-chopstick-sleeve', 'night_market', 'market_hidden_menu'],
  ['bubble-tea-sticker', 'night_market', 'market_lantern_walk'],
  ['late-night-receipt', 'night_market', 'market_hidden_menu', 'night'],
  ['mint-tin', 'night_market', 'market_closing_help'],
  ['breakfast-sleeve', 'night_market', 'market_hidden_menu', 'morning'],
  ['crooked-dumpling-model', 'night_market', 'market_hidden_menu'],
  ['wrong-name-sleeve', 'cafe', 'cafe_new_drink'],
  ['cat-coaster', 'cafe', 'cafe_cleanup'],
  ['latte-practice-card', 'cafe', 'cafe_new_drink'],
  ['coffee-bean-label', 'cafe', 'cafe_new_drink'],
  ['dessert-spoon', 'cafe', 'cafe_new_drink'],
  ['menu-recommendation', 'cafe', 'cafe_cleanup'],
  ['coffee-grounds-badge', 'cafe', 'cafe_cleanup'],
  ['solo-window-photo', 'cafe', 'cafe_window_watch'],
  ['glow-bracelet', 'music_stage', 'music_rhythm'],
  ['dance-reflective-sticker', 'music_stage', 'music_rhythm'],
  ['stamped-entry-ticket', 'music_stage', 'music_listening'],
  ['band-badge', 'music_stage', 'music_listening'],
  ['concert-leaflet', 'music_stage', 'music_listening'],
  ['dj-sticker', 'music_stage', 'music_rhythm'],
  ['sealed-earplugs', 'music_stage', 'music_listening'],
  ['curtain-paper-flower', 'music_stage', 'music_stage_setup'],
  ['arcade-ticket', 'arcade', 'arcade_free_play'],
  ['souvenir-arcade-token', 'arcade', 'arcade_free_play'],
  ['plush-keychain', 'arcade', 'arcade_skill_try'],
  ['rhythm-scorecard', 'arcade', 'arcade_skill_try'],
  ['karaoke-songlist', 'arcade', 'arcade_skill_try'],
  ['billiards-scorecard', 'arcade', 'arcade_skill_try'],
  ['boardgame-role-card', 'arcade', 'arcade_free_play'],
  ['paper-crown', 'arcade', 'arcade_skill_try', 'win'],
  ['old-bookmark', 'bookshop', 'bookshop_browse'],
  ['bookplate', 'bookshop', 'bookshop_shelving'],
  ['typewriter-postcard', 'bookshop', 'bookshop_browse'],
  ['washi-sample', 'bookshop', 'bookshop_browse'],
  ['wudaokou-pixel-sticker', 'bookshop', 'bookshop_browse'],
  ['crooked-print', 'bookshop', 'bookshop_browse'],
  ['building-sketch', 'bookshop', 'bookshop_note'],
  ['folded-mini-book', 'bookshop', 'bookshop_browse'],
  ['metro-ticket-sticker', 'night_market', 'market_lantern_walk'],
  ['night-route-card', 'bookshop', 'bookshop_note', 'night'],
  ['fallen-leaf', 'bookshop', 'bookshop_note'],
  ['pressed-flower', 'bookshop', 'bookshop_browse'],
  ['street-rubbing', 'bookshop', 'bookshop_note'],
  ['rain-sticker', 'bookshop', 'bookshop_note', 'rain'],
  ['before-dawn-photo', 'bookshop', 'bookshop_note', 'dawn'],
  ['square-stamp-card', 'night_market', 'market_lantern_walk'],
  ['idea-napkin', 'ai_community', 'ai_demo_gallery'],
  ['question-notes', 'ai_community', 'ai_demo_gallery'],
  ['conference-pass', 'ai_community', 'ai_demo_gallery'],
  ['crooked-printed-cat', 'ai_community', 'ai_project_workshop'],
  ['open-source-sticker', 'ai_community', 'ai_demo_gallery'],
  ['escape-keycap', 'ai_community', 'ai_project_workshop'],
  ['error-screenshot', 'ai_community', 'ai_project_workshop', 'fail'],
  ['nameless-project-card', 'ai_community', 'ai_project_workshop', 'maker'],
  ['team-photo', 'arcade', 'arcade_machine_test', 'partner'],
  ['friendship-bracelet', 'cafe', 'cafe_cleanup'],
  ['night-run-bib', 'night_market', 'market_lantern_walk', 'night'],
  ['volunteer-sticker', 'music_stage', 'music_stage_setup'],
  ['shared-doodle', 'cafe', 'cafe_new_drink', 'partner'],
  ['paper-airplane', 'bookshop', 'bookshop_shelving', 'partner'],
  ['offkey-receipt', 'arcade', 'arcade_skill_try', 'chorus'],
];

type Chapter = { venue: PetVenueId; en: string; zh: string; reward?: string; ability: Ability };
export const PET_STORIES: Record<StoryId, readonly Chapter[]> = {
  music: [
    {
      venue: 'music_stage',
      en: 'Listen to a full fictional band performance and ask the DJ about its songs.',
      zh: '听完虚构乐队的演出，向 DJ 询问歌目。',
      reward: 'wdk-dj-setlist',
      ability: 'charm',
    },
    {
      venue: 'music_stage',
      en: 'Return with the remembered setlist and work with the DJ on a new rhythm.',
      zh: '带着记住的歌单回访，和 DJ 一起练习新节奏。',
      ability: 'creativity',
    },
    {
      venue: 'music_stage',
      en: 'Join the final encore of the fictional band and receive its commemorative record.',
      zh: '参加虚构乐队的返场，完成歌单故事并获赠纪念唱片。',
      reward: 'wdk-midnight-vinyl',
      ability: 'creativity',
    },
  ],
  food: [
    {
      venue: 'night_market',
      en: 'Help the stall owner organize ingredients and learn their hidden menu.',
      zh: '帮摊主整理食材，了解隐藏菜单。',
      reward: 'wdk-hidden-menu',
      ability: 'charm',
    },
    {
      venue: 'night_market',
      en: 'Try the saved recipe with the vendor; an accidental combination is imperfect but edible.',
      zh: '和摊主试做记下的食谱，意外组合虽然失败但仍能吃。',
      reward: 'wdk-failed-recipe',
      ability: 'creativity',
    },
    {
      venue: 'night_market',
      en: 'Revisit the vendor, improve the unexpected recipe and complete the fictional food trail.',
      zh: '回访摊主，改进意外食谱，完成游戏里的美食探索。',
      reward: 'wdk-foodie-golden-spoon',
      ability: 'creativity',
    },
  ],
  night: [
    {
      venue: 'bookshop',
      en: 'Find a note in an old book and verify its first clue with the bookseller.',
      zh: '在旧书中找到便签，向店员核实第一条线索。',
      reward: 'wdk-mysterious-note',
      ability: 'knowledge',
    },
    {
      venue: 'bookshop',
      en: 'Cross-check the saved note with the alley sign and street rubbing; connect the three real clue points.',
      zh: '将记下的便签与巷口标志、街角拓印逐一核对，串起三个线索点。',
      reward: 'wdk-rain-graffiti-map',
      ability: 'knowledge',
    },
    {
      venue: 'bookshop',
      en: 'Follow the verified map before dawn and quietly witness the city waking up alone.',
      zh: '天亮前沿核实的地图独行，安静见证城市醒来。',
      reward: 'wdk-before-city-awakes',
      ability: 'creativity',
    },
  ],
  research: [
    {
      venue: 'ai_community',
      en: 'Discuss a concrete idea with the fictional maker and write a small project proposal.',
      zh: '和游戏创作者讨论一个具体点子，记下项目方案。',
      ability: 'knowledge',
    },
    {
      venue: 'ai_community',
      en: 'Build and run the fictional demo once with the maker; record a working result.',
      zh: '和创作者完成一次能运行的游戏内 Demo，记下成功结果。',
      reward: 'wdk-demo-usb',
      ability: 'knowledge',
    },
    {
      venue: 'ai_community',
      en: 'Compare the saved demo results and write a fictional paper draft.',
      zh: '对比已记录的 Demo 结果，写成游戏里的论文初稿。',
      ability: 'knowledge',
    },
    {
      venue: 'ai_community',
      en: 'Submit the fictional draft for in-game review and record the request for revisions.',
      zh: '提交游戏内论文初稿，收到并记录退修意见。',
      reward: 'wdk-reviewer-two',
      ability: 'knowledge',
    },
    {
      venue: 'ai_community',
      en: 'Address the saved review comments and complete a fictional in-game publication achievement.',
      zh: '回应已保存的审稿意见，完成明确属于游戏虚构的论文成就。',
      reward: 'wdk-journal-acceptance',
      ability: 'knowledge',
    },
  ],
};

export const PET_BOUND_ITEM_IDS = new Set([
  ...bindings.map(([id]) => `wdk-${id}`),
  ...Object.values(PET_STORIES).flatMap((chapters) =>
    chapters.flatMap((chapter) => (chapter.reward ? [chapter.reward] : [])),
  ),
]);

export function legalPetOpportunities(input: {
  contentVersion?: string;
  now: number;
  seed: string;
  step: number;
  energy: number;
  budget: number;
  coinPaid: boolean;
  storyAdvanced?: string;
  chapters: Partial<Record<StoryId, number>>;
  previousActions: string[];
  previousScenes?: { sceneKey?: string; smallMishap?: boolean }[];
  owned: string[];
  abilities?: Partial<Record<Ability, number>>;
}): PetOpportunity[] {
  const hour = new Date(input.now + 8 * 3600_000).getUTCHours();
  const weather =
    deterministicUnit('wudaokou-weather', String(Math.floor(input.now / 21600_000))) < 0.25
      ? 'rain'
      : 'clear';
  const choices: PetOpportunity[] = [];
  for (const [suffix, venue, family, condition] of bindings) {
    if (isHomecomingContent(input.contentVersion) && LEGACY_ONLY_ACTIVITY_ITEMS.has(suffix))
      continue;
    const item = PET_ITEM_BY_ID.get(`wdk-${suffix}`)!;
    if (GATED_PET_ITEM_IDS.has(item.id) || (!item.repeatable && input.owned.includes(item.id)))
      continue;
    if (condition === 'night' && hour >= 6 && hour < 19) continue;
    if (condition === 'morning' && (hour < 6 || hour >= 10)) continue;
    if (condition === 'dawn' && (hour < 4 || hour >= 6)) continue;
    if (condition === 'rain' && weather !== 'rain') continue;
    const energyDelta = condition === 'partner' || condition === 'chorus' ? -10 : -6;
    if (input.energy + energyDelta < 0) continue;
    const id = `activity:${item.id}`;
    if (input.previousActions.at(-1) === id) continue;
    const won =
      deterministicUnit(input.seed, `${input.step}:${id}`) <
      0.65 + Math.min(100, Math.max(0, input.abilities?.creativity ?? 10)) / 500;
    choices.push({
      id,
      venue,
      family,
      description: PET_ACTIVITY_FACTS[suffix][0],
      descriptionZh: PET_ACTIVITY_FACTS[suffix][1],
      labelKey: id,
      summaryKey: id,
      energyDelta,
      moodDelta: 2,
      items: condition === 'win' && !won ? [] : [item.id],
      outcome: condition === 'fail' || (condition === 'win' && !won) ? 'failed' : 'success',
      participants:
        condition === 'partner' || condition === 'chorus'
          ? [`npc:${venue}:host`]
          : condition === 'maker'
            ? ['npc:ai_community:maker']
            : [],
      ability:
        venue === 'bookshop' || venue === 'ai_community'
          ? 'knowledge'
          : venue === 'music_stage' || venue === 'arcade'
            ? 'creativity'
            : 'charm',
      supplyTag:
        venue === 'bookshop' || venue === 'ai_community'
          ? 'research'
          : venue === 'music_stage' || venue === 'arcade'
            ? 'creative'
            : undefined,
    });
  }
  for (const template of PET_EVENT_TEMPLATES) {
    for (const action of template.actions.filter(
      (a) =>
        a.energyDelta > 0 ||
        a.coinReward ||
        a.coinCost ||
        (isPostcardContent(input.contentVersion) && POSTCARD_ORDINARY_ACTIONS.has(a.id)),
    )) {
      if ((action.coinReward && input.coinPaid) || input.energy + action.energyDelta < 0) continue;
      choices.push({
        ...action,
        storyId: undefined,
        venue: template.venue,
        family: template.id,
        description: petActionSummary(action.id, 'en'),
        descriptionZh: petActionSummary(action.id, 'zh'),
        items: [],
        ability: action.coinReward ? 'charm' : undefined,
      });
    }
  }
  if (isPostcardContent(input.contentVersion) && canMakePeace(input.previousScenes ?? [])) {
    const scene = POSTCARD_SCENES['nightclub-making-peace'];
    choices.push({
      id: RECONCILE_ACTION,
      labelKey: RECONCILE_ACTION,
      summaryKey: RECONCILE_ACTION,
      venue: 'music_stage',
      family: 'music_rhythm',
      energyDelta: 8,
      moodDelta: 2,
      description: scene.en,
      descriptionZh: scene.zh,
      items: [],
    });
  }
  if (!input.storyAdvanced && input.energy >= 10) {
    for (const story of Object.keys(PET_STORIES) as StoryId[]) {
      const index = input.chapters[story] ?? 0;
      const chapter = PET_STORIES[story][index];
      if (!chapter || (story === 'night' && index === 2 && (hour < 4 || hour >= 6))) continue;
      choices.push({
        id: `story:${story}:${index + 1}`,
        venue: chapter.venue,
        family:
          story === 'music'
            ? 'music_rhythm'
            : story === 'food'
              ? 'market_hidden_menu'
              : story === 'night'
                ? 'bookshop_note'
                : 'ai_project_workshop',
        description: chapter.en,
        descriptionZh: chapter.zh,
        labelKey: `story:${story}:${index + 1}`,
        summaryKey: `story:${story}:${index + 1}`,
        energyDelta: -10,
        moodDelta: 4,
        items: chapter.reward ? [chapter.reward] : [],
        storyId: story,
        chapter: index + 1,
        guaranteedItem: chapter.reward,
        ability: chapter.ability,
        supplyTag:
          chapter.ability === 'knowledge'
            ? 'research'
            : chapter.ability === 'creativity'
              ? 'creative'
              : undefined,
      });
    }
  }
  return choices
    .filter((choice) => (choice.coinCost ?? 0) <= input.budget)
    .map((choice) => {
      const key = choice.id.replace(/^activity:wdk-/, '');
      const copy = isHomecomingContent(input.contentVersion) ? NEW_ACTIVITY_COPY[key] : undefined;
      return copy ? { ...choice, description: copy[0], descriptionZh: copy[1] } : choice;
    });
}

export function choosePetFallback(choices: PetOpportunity[], energy: number): PetOpportunity {
  const rest = choices.find((choice) => choice.energyDelta > 0);
  if (energy < 25 && rest) return rest;
  // Failure fallback is quiet, never a fabricated successful challenge or reward.
  return rest ?? choices[0];
}
