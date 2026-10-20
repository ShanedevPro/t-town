/** A small projection of authorized records, never generated narrative or owner data. */
export type PetSocialFacts = {
  self: { name: string; species: string };
  visibleEncounterCount: number;
  otherPets: {
    encounterId: string;
    kind: 'other_player_pet';
    venue: string;
    name?: string;
    species?: string;
  }[];
  scope: string;
  fact: string;
};

export function buildPetSocialFacts(
  self: PetSocialFacts['self'],
  encounters: { encounterId: string; venue: string; name: string; species: string }[],
  anonymous = false,
): PetSocialFacts {
  return {
    self,
    visibleEncounterCount: encounters.length,
    otherPets: encounters.map(({ encounterId, venue, name, species }) => ({
      encounterId,
      venue,
      kind: 'other_player_pet',
      ...(anonymous ? {} : { name, species }),
    })),
    scope:
      'Currently shareable saved encounters for this trip, not just the selected photo. The photo NPC list is separate. Names are labels, not identities; self is never a counterpart.',
    fact: encounters.length
      ? "You met another player's pet on this trip. Do not deny this meeting or call that pet an NPC. No relationship between the owners is known."
      : 'No shareable encounter record is supplied. This does not establish that no meeting ever happened. Do not invent or infer hidden meetings. Omit the meeting topic entirely when no shareable record is supplied, even if the mission hoped to meet someone. Never write "did not meet anyone" or "没遇到其他小伙伴". Describe a saved activity instead.',
  };
}

/** Only catches the demonstrated contradictions. This is NOT a general prose fact checker. */
export function contradictsPetSocialFacts(
  text: string,
  facts: Pick<PetSocialFacts, 'visibleEncounterCount' | 'otherPets'>,
): boolean {
  // An empty authorized projection is not proof of absence (consent/blocking/deletion).
  // Apply blanket-denial checks equally to empty and nonempty projections.
  const clauses = text.match(/[^.!?。！？;；\n]+[.!?。！？;；]?/gu) ?? [];
  for (const clause of clauses) {
    if (/[?？]$/u.test(clause)) continue;
    // Limit denials to other pets/anyone, not items or other activities.
    const denial =
      /(?:没(?:有)?|未曾|并未|从未)(?:能|有|再|真正|实际|真的|能够|能再)?(?:遇到|遇见|碰到|见到|结识|认识|碰见)(?:过)?(?:任何|什么|其他(?:的)?|别的|别人的|新的)?(?:宠物|小伙伴|朋友|谁|任何人)/u.test(
        clause,
      ) ||
      /\b(?:did(?:n't| not)|haven't|have not|never)\s+(?:actually\s+)?(?:meet|met|encounter|encountered)\s+(?:(?:any|other|another|new|any other)\s+)*(?:pets?|anyone|friends?)\b/iu.test(
        clause,
      ) ||
      /\b(?:met|encountered)\s+no\s+(?:other\s+)?(?:pets?|one)\b/iu.test(clause) ||
      /\bno (?:pet )?meetings\b(?!\s+(?:record|data))/iu.test(clause);
    // Questions and conditional/quoted hypotheticals are not factual denials.
    if (denial && !/(?:如果|假如|要是|是否|有没有|你问|\bif\b|\byou ask)/iu.test(clause))
      return true;
    for (const pet of facts.otherPets) {
      if (!pet.name) continue;
      const escaped = pet.name.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
      const npcClaim = new RegExp(
        `${escaped}(?:\\s*[，,]?\\s*)(?:(?:只是|就是|是|属于)(?:个|一个|一位)?(?:本地|当地|虚构的|游戏里的|访客)*\\s*NPC|(?:is|was)\\s+(?:(?:just|only|a|an|local|fictional|visitor)\\s+)*NPC)`,
        'iu',
      );
      if (npcClaim.test(clause)) return true;
    }
  }
  return false;
}

export function petSocialFallback(facts: PetSocialFacts, language: string): string {
  if (facts.visibleEncounterCount) {
    const names = [...new Set(facts.otherPets.flatMap((pet) => (pet.name ? [pet.name] : [])))];
    return language === 'zh'
      ? `这次旅行中，我确实遇到了${names.length ? names.join('、') : '另一位玩家的宠物'}。这次相遇已经记在旅行记录里了。`
      : `On this trip, I did meet ${names.length ? names.join(' and ') : "another player's pet"}. That meeting is saved in my travel journal.`;
  }
  return language === 'zh'
    ? '这次旅行的记录还在。不过，目前没有可以分享的相遇记录，我不想把没确认的事情说成真的。'
    : 'My travel records are still here. I do not have a shareable meeting record to describe, and I do not want to make one up.';
}
