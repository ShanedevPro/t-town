import type { PetVenueId } from './game';

export type PetEventAction = {
  id: string;
  labelKey: string;
  summaryKey: string;
  energyDelta: number;
  moodDelta: number;
  coinReward?: number;
  coinCost?: number;
  storyId?: 'music' | 'food' | 'night' | 'research';
  supplyTag?: 'energy' | 'mood' | 'research' | 'creative';
};

export type PetEventTemplate = {
  id: string;
  venue: PetVenueId;
  kind: 'solo' | 'activity' | 'shared';
  titleKey: string;
  actions: readonly PetEventAction[];
  itemCandidateIds: readonly string[];
};

const template = (
  id: string,
  venue: PetVenueId,
  kind: PetEventTemplate['kind'],
  actions: readonly PetEventAction[],
): PetEventTemplate => ({
  id,
  venue,
  kind,
  titleKey: `pet.events.${id}.title`,
  actions,
  // Families do not grant venue-wide rewards. opportunities.ts binds exact actions.
  itemCandidateIds: [],
});

const explore = (id: string, storyId?: PetEventAction['storyId']): PetEventAction => ({
  id,
  labelKey: `pet.actions.${id}`,
  summaryKey: `pet.summaries.${id}`,
  energyDelta: -6,
  moodDelta: 2,
  storyId,
});

const rest = (id: string): PetEventAction => ({
  id,
  labelKey: `pet.actions.${id}`,
  summaryKey: `pet.summaries.${id}`,
  energyDelta: 8,
  moodDelta: 2,
});

const challenge = (
  id: string,
  supplyTag?: PetEventAction['supplyTag'],
  storyId?: PetEventAction['storyId'],
): PetEventAction => ({
  id,
  labelKey: `pet.actions.${id}`,
  summaryKey: `pet.summaries.${id}`,
  energyDelta: -10,
  moodDelta: 4,
  supplyTag,
  storyId,
});

const help = (id: string, reward: 5 | 10, storyId?: PetEventAction['storyId']): PetEventAction => ({
  id,
  labelKey: `pet.actions.${id}`,
  summaryKey: `pet.summaries.${id}`,
  energyDelta: -10,
  moodDelta: 5,
  coinReward: reward,
  storyId,
});

const paidExplore = (
  id: string,
  coinCost: 2 | 3,
  storyId?: PetEventAction['storyId'],
): PetEventAction => ({
  ...explore(id, storyId),
  coinCost,
  moodDelta: 4,
});

export const PET_EVENT_TEMPLATES: readonly PetEventTemplate[] = [
  template('market_lantern_walk', 'night_market', 'solo', [
    explore('notice_market_lanterns', 'night'),
    rest('rest_by_warm_stall'),
  ]),
  template('market_hidden_menu', 'night_market', 'activity', [
    challenge('follow_hidden_menu_clue', 'energy', 'food'),
    paidExplore('taste_small_sample', 2, 'food'),
  ]),
  template('market_closing_help', 'night_market', 'shared', [
    help('help_market_close', 5, 'night'),
    rest('thank_vendor_and_rest'),
  ]),
  template('cafe_window_watch', 'cafe', 'solo', [
    explore('watch_cafe_street'),
    rest('rest_in_cafe_corner'),
  ]),
  template('cafe_new_drink', 'cafe', 'activity', [
    challenge('name_new_cafe_drink', 'creative', 'food'),
    explore('read_cup_sleeve_note', 'food'),
  ]),
  template('cafe_cleanup', 'cafe', 'shared', [
    help('help_cafe_recycle', 5, 'food'),
    rest('chat_with_cafe_owner'),
  ]),
  template('music_listening', 'music_stage', 'solo', [
    explore('listen_to_rehearsal', 'music'),
    rest('rest_between_songs'),
  ]),
  template('music_rhythm', 'music_stage', 'activity', [
    { ...challenge('try_rhythm_pattern', 'creative', 'music'), coinCost: 2 },
    explore('study_dj_setlist', 'music'),
  ]),
  template('music_stage_setup', 'music_stage', 'shared', [
    help('help_music_stage_setup', 5, 'music'),
    rest('cheer_for_performers'),
  ]),
  template('arcade_free_play', 'arcade', 'solo', [
    explore('inspect_retro_cabinets'),
    rest('watch_high_scores'),
  ]),
  template('arcade_skill_try', 'arcade', 'activity', [
    { ...challenge('try_arcade_challenge', 'energy'), coinCost: 3 },
    explore('play_quiet_puzzle'),
  ]),
  template('arcade_machine_test', 'arcade', 'shared', [
    help('help_test_arcade_machine', 5),
    rest('report_arcade_notes'),
  ]),
  template('bookshop_browse', 'bookshop', 'solo', [
    explore('browse_bookshop_shelves', 'research'),
    rest('read_in_quiet_corner'),
  ]),
  template('bookshop_note', 'bookshop', 'activity', [
    challenge('trace_mysterious_note', 'research', 'research'),
    explore('ask_about_old_book', 'research'),
  ]),
  template('bookshop_shelving', 'bookshop', 'shared', [
    help('help_shelve_books', 5, 'research'),
    rest('trade_book_recommendation'),
  ]),
  template('ai_demo_gallery', 'ai_community', 'solo', [
    explore('tour_ai_demo_gallery', 'research'),
    rest('sketch_idea_napkin'),
  ]),
  template('ai_project_workshop', 'ai_community', 'activity', [
    challenge('improve_demo_idea', 'research', 'research'),
    explore('ask_maker_question', 'research'),
  ]),
  template('ai_bug_bounty', 'ai_community', 'shared', [
    help('help_find_demo_bug', 10, 'research'),
    rest('write_kind_feedback'),
  ]),
] as const;

export const PET_EVENTS_BY_VENUE = new Map(
  ([
    'night_market',
    'cafe',
    'music_stage',
    'arcade',
    'bookshop',
    'ai_community',
  ] as const).map((venue) => [
    venue,
    PET_EVENT_TEMPLATES.filter((event) => event.venue === venue),
  ]),
);

export const PET_COIN_EVENT_ACTIONS = new Map(
  PET_EVENT_TEMPLATES.flatMap((event) =>
    event.actions
      .filter((action) => action.coinReward)
      .map((action) => [action.id, action.coinReward ?? 0] as const),
  ),
);
