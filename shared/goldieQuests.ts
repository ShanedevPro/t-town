export const GOLDIE_QUEST_VERSION = 2;
export type QuestFact =
  | 'moved'
  | 'goldie_met'
  | 'pet_named'
  | 'pavilion_read'
  | 'plan_saved'
  | 'pet_cared'
  | 'resident_greeted'
  | 'card_published'
  | 'forum_read'
  | 'trip_started'
  | 'report_read';
export type QuestId =
  | 'first_steps'
  | 'companion'
  | 'pavilion'
  | 'preparation'
  | 'care'
  | 'greeting'
  | 'card'
  | 'forum'
  | 'departure'
  | 'homecoming';
export type QuestDefinition = {
  id: QuestId;
  core: boolean;
  title: [string, string];
  description: [string, string];
  checks: { fact: QuestFact; label: [string, string] }[];
  destination: string;
  icon: string;
  item?: string;
};
export const GOLDIE_QUESTS: QuestDefinition[] = [
  {
    id: 'companion',
    core: true,
    title: ['认识新伙伴', 'Meet your companion'],
    description: [
      '领养一只小伙伴，给它起个喜欢的名字。它会陪你一起探索校园。',
      'Adopt a companion and choose a name. You can explore campus together.',
    ],
    checks: [{ fact: 'pet_named', label: ['领养并为伙伴取名', 'Adopt and name your pet'] }],
    destination: 'pet',
    icon: 'pet',
  },
  {
    id: 'first_steps',
    core: true,
    title: ['和小金打个招呼', 'Meet Goldie'],
    description: [
      '点击空地走几步，再来找我打个招呼。你的校园生活，从这里开始！',
      'Take a few steps, then come say hello. Your campus story starts here!',
    ],
    checks: [
      { fact: 'moved', label: ['在校园里走一走', 'Walk around campus'] },
      { fact: 'goldie_met', label: ['走到小金身边', 'Meet Goldie'] },
    ],
    destination: 'goldie',
    icon: 'book',
  },
  {
    id: 'pavilion',
    core: true,
    title: ['读一读小镇今日', 'Read Town Today'],
    description: [
      '想知道小镇发生了什么？去湖边小亭翻开《小镇今日》。报纸尚未出版也没关系，不必等它准备好。',
      'Visit the lakeside pavilion and open Town Today. Its current publication status counts too; no need to wait.',
    ],
    checks: [
      { fact: 'pet_named', label: ['认识自己的小伙伴', 'Meet your companion'] },
      {
        fact: 'pavilion_read',
        label: ['走进小亭，打开小镇今日', 'Visit the pavilion and open Town Today'],
      },
    ],
    destination: 'pavilion',
    icon: 'newspaper',
    item: 'wdk-rice-ball',
  },
  {
    id: 'preparation',
    core: true,
    title: ['为伙伴准备旅行', 'Plan your companion’s trip'],
    description: [
      '走到地铁站，写下旅行计划并保存。现在不用出发，也不用花金币；晚上再决定去哪里！',
      'Visit the metro and save a trip plan. No departure or coins are needed now.',
    ],
    checks: [
      { fact: 'plan_saved', label: ['到地铁站保存旅行计划', 'Save a travel plan at the metro'] },
    ],
    destination: 'metro',
    icon: 'train',
    item: 'wdk-hot-coffee',
  },
  {
    id: 'care',
    core: false,
    title: ['照顾新伙伴', 'Care for your companion'],
    description: [
      '用一份补给照顾小伙伴。留意体力和心情，选一件现在用得上的小物。',
      'Use a supply that helps your pet’s current energy or mood.',
    ],
    checks: [{ fact: 'pet_cared', label: ['成功使用一份宠物补给', 'Use a pet-care supply'] }],
    destination: 'pet',
    icon: 'pet',
    item: 'wdk-small-cake',
  },
  {
    id: 'greeting',
    core: false,
    title: ['和居民打个招呼', 'Say hello to a resident'],
    description: [
      '在通讯录里选一位校园居民，发出你的第一句问候。不用等回复，也算迈出了一步。',
      'Choose a campus resident in Contacts and send a greeting. No reply is required.',
    ],
    checks: [
      {
        fact: 'resident_greeted',
        label: ['向校园居民发送一条消息', 'Send a message to a resident'],
      },
    ],
    destination: 'contacts',
    icon: 'chat',
  },
  {
    id: 'card',
    core: false,
    title: ['让同学认识你', 'Let students meet you'],
    description: [
      '愿意公开介绍自己时，在信号台发布你的卡片。写下兴趣，让同学更容易认识你。',
      'When you feel ready, publish your card in Signal Station so others can discover your interests.',
    ],
    checks: [{ fact: 'card_published', label: ['发布一张公开卡片', 'Publish a public card'] }],
    destination: 'card',
    icon: 'signal',
  },
  {
    id: 'forum',
    core: false,
    title: ['看看同学在聊什么', 'See the conversation'],
    description: [
      '打开信号台里的论坛，看看大家在聊什么。暂时没有帖子也没关系，不需要发帖。',
      'Open the forum inside Signal Station. An empty board counts too; posting is not required.',
    ],
    checks: [
      { fact: 'forum_read', label: ['浏览信号台的论坛', 'Browse the Signal Station forum'] },
    ],
    destination: 'forum',
    icon: 'chat',
  },
  {
    id: 'departure',
    core: false,
    title: ['第一次出发', 'Your first departure'],
    description: [
      '每晚 20:00–24:00（北京时间）可以从地铁站出发。确认计划，让小伙伴去探索。',
      'Depart from the metro between 20:00 and midnight Beijing time. Confirm the plan and let your pet explore.',
    ],
    checks: [{ fact: 'trip_started', label: ['开始一次真实旅行', 'Start a real trip'] }],
    destination: 'metro',
    icon: 'train',
  },
  {
    id: 'homecoming',
    core: false,
    title: ['欢迎回家', 'Welcome home'],
    description: [
      '小伙伴回来后，打开这次旅行的报告，听听它遇到了什么。普通旅行约需 8 小时。',
      'After your pet returns, open its trip report. A normal trip takes about eight hours.',
    ],
    checks: [
      { fact: 'report_read', label: ['阅读已完成旅行的报告', 'Read a completed trip report'] },
    ],
    destination: 'pet',
    icon: 'book',
    item: 'wdk-rice-ball',
  },
];
export type QuestState = {
  coins?: number;
  companion?: { species: string; name: string };
  companionWelcomeSeenAt?: number;
  goldieWelcomeSeenAt?: number;
  version: number;
  facts: QuestFact[];
  claimed: QuestId[];
  tracked: QuestId;
  paused: boolean;
  graduatedAt?: number;
};
export type QuestReceipt = {
  requestId: string;
  questIds: QuestId[];
  coins: number;
  items: { itemId: string; quantity: number }[];
  claimedAt: number;
};
export const initialQuestState = (): QuestState => ({
  version: GOLDIE_QUEST_VERSION,
  facts: [],
  claimed: [],
  tracked: 'companion',
  paused: false,
});
export const questComplete = (quest: QuestDefinition, facts: readonly string[]) =>
  quest.checks.every((c) => facts.includes(c.fact));
export const coreComplete = (state: QuestState) =>
  GOLDIE_QUESTS.filter((q) => q.core).every((q) => state.claimed.includes(q.id));
export function recommendedQuest(state: QuestState): QuestId {
  return GOLDIE_QUESTS.find((q) => q.core && !questComplete(q, state.facts))?.id ?? 'first_steps';
}

/** A publication may be pending or failed; that is distinct from failing to load the page. */
export function townDailyVisitLoaded(response: { enabled: boolean; status: string } | undefined) {
  return Boolean(
    response?.enabled && ['ready', 'empty', 'generating', 'failed'].includes(response.status),
  );
}

/** One source for the journal, tracker, and map marker. Reward collection never gates exploration. */
export const coreActionsComplete = (state: QuestState) =>
  GOLDIE_QUESTS.filter((q) => q.core).every((q) => questComplete(q, state.facts));
export function effectiveTrackedQuest(state: QuestState): QuestId {
  const selected = GOLDIE_QUESTS.find((q) => q.id === state.tracked);
  return selected && !selected.core ? selected.id : recommendedQuest(state);
}
export function questStatus(quest: QuestDefinition, state: QuestState) {
  if (state.claimed.includes(quest.id)) return 'claimed';
  if (questComplete(quest, state.facts)) return 'ready';
  return effectiveTrackedQuest(state) === quest.id ? 'active' : 'later';
}
export function questMarker(state: QuestState): '!' | '?' | null {
  if (
    GOLDIE_QUESTS.some((q) => questStatus(q, state) === 'ready') ||
    (!state.graduatedAt && coreActionsComplete(state))
  )
    return '?';
  return !state.graduatedAt && !state.goldieWelcomeSeenAt ? '!' : null;
}
export const questActionLabels: Record<QuestId, [string, string]> = {
  companion: ['认识伙伴', 'Meet your pet'],
  first_steps: ['去找小金', 'Visit Goldie'],
  pavilion: ['前往湖边小亭', 'Visit the pavilion'],
  preparation: ['前往地铁站', 'Visit the metro'],
  care: ['照顾伙伴', 'Care for your pet'],
  greeting: ['打开通讯录', 'Open Contacts'],
  card: ['制作卡片', 'Create a card'],
  forum: ['浏览论坛', 'Browse the forum'],
  departure: ['前往地铁站', 'Visit the metro'],
  homecoming: ['查看旅行报告', 'Read the report'],
};
export function questObjective(state: QuestState) {
  const id = effectiveTrackedQuest(state);
  const quest = GOLDIE_QUESTS.find((q) => q.id === id)!;
  const finishing = quest.core && !state.graduatedAt && coreActionsComplete(state);
  const companionWelcome =
    !state.graduatedAt &&
    state.facts.includes('pet_named') &&
    !state.companionWelcomeSeenAt &&
    quest.core;
  const reward = questStatus(quest, state) === 'ready';
  return {
    quest,
    finishing,
    destination: companionWelcome ? 'pet' : finishing || reward ? 'goldie' : quest.destination,
    title: companionWelcome
      ? ['认识你的新伙伴', 'Meet your new companion']
      : finishing
        ? ['回去找小金', 'Return to Goldie']
        : quest.title,
    description: companionWelcome
      ? ['看看它能做什么，再一起认识小金', 'Meet your companion, then visit Goldie together']
      : finishing
        ? ['回到小金身边，领取奖励并完成报到', 'Collect your rewards and finish reporting in']
        : reward
          ? [
              '奖励可以留着，方便时再找小金领取',
              'Collect your reward from Goldie whenever you like',
            ]
          : (quest.checks.find((c) => !state.facts.includes(c.fact))?.label ?? quest.description),
    action: companionWelcome
      ? ['认识伙伴', 'Meet your pet']
      : finishing || reward
        ? ['去找小金', 'Visit Goldie']
        : questActionLabels[id],
  };
}
