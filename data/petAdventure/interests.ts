import type { PetVenueId } from './game';
import { isHomecomingContent } from './homecoming';

const venueWords: Record<PetVenueId, RegExp> = {
  night_market: /food|eat|market|美食|吃|夜市|市集/iu,
  cafe: /caf[eé]|coffee|calm|rest|咖啡|松弛|休息/iu,
  music_stage: /music|song|concert|音乐|歌|演出/iu,
  arcade: /arcade|game|play|(?:pc|internet|computer|gaming|cyber)[\s-]*caf[eé]|游戏|玩|网[吧咖]/iu,
  bookshop: /book|read|curious|书|阅读|好奇|观察/iu,
  ai_community: /research|idea|invent|creative|科研|点子|研究|创意/iu,
};

/** Rank only already-legal offers. Preferences never authorize loot or spending. */
export function petInterestScore(
  venue: PetVenueId,
  instruction: string,
  personality: string,
  contentVersion?: string,
  encounters = false,
) {
  // A PC/internet cafe is a gaming venue, not evidence of a coffee-shop preference.
  // Keep separately mentioned coffee/rest preferences in mixed instructions.
  if (venue === 'cafe') {
    const gamingCafe = /\b(?:pc|internet|gaming|computer|cyber)[\s-]*caf[eé]s?(?![\p{L}\p{N}])/giu;
    instruction = instruction.replace(gamingCafe, ' ');
    personality = personality.replace(gamingCafe, ' ');
  }
  if (isHomecomingContent(contentVersion)) {
    const quiet = /quiet|calm|alone|安静|独自|一个人|不.*社交/iu.test(instruction);
    const words =
      venue === 'music_stage'
        ? /nightclub|dance|dj|夜店|跳舞|蹦迪/iu
        : venue === 'arcade'
          ? /(?:pc|internet|computer|gaming|cyber)[\s-]*caf[eé]|computer|gaming|网[吧咖]|电脑|电竞/iu
          : venueWords[venue];
    return (
      (words.test(instruction) ? 3 : 0) +
      (words.test(personality) ? 0.5 : 0) +
      (venue === 'music_stage' &&
      !quiet &&
      encounters &&
      /friend|meet|social|交友|朋友|认识|社交/iu.test(instruction)
        ? 2
        : 0) +
      (venue === 'music_stage' && quiet ? -3 : 0)
    );
  }
  return (
    (venueWords[venue].test(instruction) ? 3 : 0) + (venueWords[venue].test(personality) ? 0.5 : 0)
  );
}
