import { type GameId } from '../aiTown/ids';
import { resolveCharacterKey } from '../../data/characterCatalog';
import { getActiveCampusNpcs } from './npcs';

type NpcPlayerDescription = {
  playerId: string;
  name: string;
  character: string;
  governanceRole?: string;
  universityId?: string;
};

export function buildCampusNpcViews({
  universityId,
  currentPlayerIds,
  playerDescriptions,
}: {
  universityId: string;
  currentPlayerIds: ReadonlySet<string>;
  playerDescriptions: readonly NpcPlayerDescription[];
}) {
  const descriptionsByRole = new Map(
    playerDescriptions
      .filter(
        (description) =>
          currentPlayerIds.has(description.playerId) &&
          description.universityId === universityId &&
          description.governanceRole,
      )
      .map((description) => [description.governanceRole, description]),
  );

  return getActiveCampusNpcs(universityId).flatMap((npc) => {
    const playerDescription = descriptionsByRole.get(npc.role);
    if (!playerDescription) {
      return [];
    }

    return [
      {
        universityId,
        role: npc.role,
        playerId: playerDescription.playerId as GameId<'players'>,
        name: npc.name,
        character: resolveCharacterKey(playerDescription.character, npc.role),
        portraitKey: portraitKeyForRole(npc.role),
      },
    ];
  });
}

function portraitKeyForRole(role: string) {
  return role
    .toLowerCase()
    .replaceAll('&', 'and')
    .replaceAll(/[^a-z0-9]+/g, '-')
    .replaceAll(/(^-|-$)/g, '');
}
