import { PET_EVENT_TEMPLATES } from './events';
import type { PetVenueId } from './game';
import { isHomecomingContent } from './homecoming';

/** Venue illustration only: this must never be presented as an earned reward. */
export function petMomentIconId(venue: PetVenueId): string {
  return {
    cafe: 'wdk-hot-coffee',
    night_market: 'wdk-ramen-sticker',
    music_stage: 'wdk-midnight-vinyl',
    arcade: 'wdk-souvenir-arcade-token',
    bookshop: 'wdk-folded-mini-book',
    ai_community: 'wdk-idea-napkin',
  }[venue];
}

export function petMomentTitle(
  actionId: string,
  venue: PetVenueId,
  language: 'en' | 'zh',
  contentVersion?: string,
) {
  const titles = {
    night_market: ['Under the lanterns', '灯火夜市'],
    cafe: ['A quiet coffee break', '咖啡馆小憩'],
    music_stage: ['A little night music', '夜晚的旋律'],
    arcade: ['One more round', '再玩一局'],
    bookshop: ['Between the pages', '书页之间'],
    ai_community: ['A little inspiration', '一点灵感'],
  };
  if (actionId.includes('help') || actionId.includes('feedback'))
    return language === 'zh' ? '举手之劳' : 'A helping paw';
  if (isHomecomingContent(contentVersion) && venue === 'music_stage')
    return language === 'zh' ? '夜店里的节奏' : 'Nightclub rhythms';
  if (isHomecomingContent(contentVersion) && venue === 'arcade')
    return language === 'zh' ? '网吧时光' : 'At the internet cafe';
  return titles[venue][language === 'zh' ? 1 : 0];
}

const actionCopy: Record<string, { en: string; zh: string }> = {
  notice_market_lanterns: {
    en: 'Followed the lanterns through the night market.',
    zh: '沿着灯笼慢慢逛过夜市。',
  },
  rest_by_warm_stall: {
    en: 'Rested beside a warm food stall.',
    zh: '在暖暖的小摊旁休息了一会儿。',
  },
  follow_hidden_menu_clue: {
    en: 'Followed a clue to a hidden menu.',
    zh: '顺着线索找到了隐藏菜单。',
  },
  taste_small_sample: { en: 'Tried a tiny market sample.', zh: '尝了一份小小的夜市试吃。' },
  help_market_close: { en: 'Helped a vendor close the stall.', zh: '帮摊主一起收好了摊位。' },
  thank_vendor_and_rest: {
    en: 'Shared thanks with a vendor and rested.',
    zh: '和摊主道谢后歇了歇。',
  },
  watch_cafe_street: { en: 'Watched the street from a cafe window.', zh: '坐在咖啡馆窗边看街景。' },
  rest_in_cafe_corner: {
    en: 'Found a quiet corner in the cafe.',
    zh: '在咖啡馆找到一个安静角落。',
  },
  name_new_cafe_drink: {
    en: 'Invented a name for a new cafe drink.',
    zh: '给咖啡馆的新饮品想了一个名字。',
  },
  read_cup_sleeve_note: {
    en: 'Found a kind note on a cup sleeve.',
    zh: '读到了杯套上的温柔留言。',
  },
  help_cafe_recycle: { en: 'Helped the cafe sort its recycling.', zh: '帮咖啡馆整理了回收物。' },
  chat_with_cafe_owner: { en: 'Chatted with the cafe owner.', zh: '和咖啡馆店主聊了一会儿。' },
  listen_to_rehearsal: { en: 'Listened to a band rehearse.', zh: '听了一场乐队彩排。' },
  rest_between_songs: { en: 'Rested in the pause between songs.', zh: '在歌曲间歇里休息。' },
  try_rhythm_pattern: { en: 'Tried a playful rhythm pattern.', zh: '试着打出一段有趣节奏。' },
  study_dj_setlist: { en: 'Studied the DJ’s set list.', zh: '认真看了 DJ 的歌单。' },
  help_music_stage_setup: { en: 'Helped set up the music stage.', zh: '帮忙布置了音乐舞台。' },
  cheer_for_performers: { en: 'Cheered for the performers.', zh: '给登台的表演者加油。' },
  inspect_retro_cabinets: {
    en: 'Inspected the retro arcade cabinets.',
    zh: '看了看街机厅里的老机器。',
  },
  watch_high_scores: { en: 'Watched the high-score board.', zh: '围观了高手榜上的新纪录。' },
  try_arcade_challenge: { en: 'Took on a small arcade challenge.', zh: '挑战了一局街机小游戏。' },
  play_quiet_puzzle: { en: 'Played a quiet puzzle game.', zh: '玩了一局安静的益智游戏。' },
  help_test_arcade_machine: {
    en: 'Helped test a repaired arcade machine.',
    zh: '帮忙测试了一台刚修好的街机。',
  },
  report_arcade_notes: {
    en: 'Shared careful notes with the arcade owner.',
    zh: '把测试笔记交给了街机厅老板。',
  },
  browse_bookshop_shelves: { en: 'Browsed the bookshop shelves.', zh: '慢慢逛过书店的书架。' },
  read_in_quiet_corner: {
    en: 'Read in a quiet bookshop corner.',
    zh: '在书店角落安静读了一会儿。',
  },
  trace_mysterious_note: {
    en: 'Traced the clues in a mysterious note.',
    zh: '追查了一张神秘纸条上的线索。',
  },
  ask_about_old_book: {
    en: 'Asked the bookseller about an old book.',
    zh: '向店员打听了一本旧书。',
  },
  help_shelve_books: { en: 'Helped return books to their shelves.', zh: '帮书店把书放回了书架。' },
  trade_book_recommendation: {
    en: 'Traded a book recommendation.',
    zh: '和店员交换了一本书的推荐。',
  },
  tour_ai_demo_gallery: {
    en: 'Toured a gallery of student AI demos.',
    zh: '参观了一圈学生 AI 作品。',
  },
  sketch_idea_napkin: { en: 'Sketched a new idea on a napkin.', zh: '在餐巾纸上画下一个新点子。' },
  improve_demo_idea: {
    en: 'Helped improve a tiny demo idea.',
    zh: '帮忙改进了一个小小的演示点子。',
  },
  ask_maker_question: {
    en: 'Asked a maker a thoughtful question.',
    zh: '认真向创作者问了一个问题。',
  },
  help_find_demo_bug: {
    en: 'Found and explained a demo bug.',
    zh: '发现并说明了一个演示程序问题。',
  },
  write_kind_feedback: { en: 'Left kind, useful feedback.', zh: '留下了友好又有用的反馈。' },
};

export function petActionSummary(actionId: string, language: 'en' | 'zh') {
  if (actionCopy[actionId]) return actionCopy[actionId][language];
  if (actionId.startsWith('story:'))
    return language === 'zh' ? '一段故事有了新的进展。' : 'A little story unfolded.';
  return language === 'zh' ? '记录了一次新的经历。' : 'A new experience to remember.';
}

export function missingPetActionCopyIds() {
  return PET_EVENT_TEMPLATES.flatMap((event) => event.actions)
    .map((action) => action.id)
    .filter((id) => !actionCopy[id]);
}
