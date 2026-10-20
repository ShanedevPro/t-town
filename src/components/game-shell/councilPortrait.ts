import {
  governanceNpcRoles,
  type GovernanceNpcRole,
} from '../../../data/governanceNpcs';
import {
  fallbackCharacterForRole,
  type CampusNpcView,
} from './npcInteraction';

function isGovernanceNpcRole(role: string): role is GovernanceNpcRole {
  return governanceNpcRoles.some((candidate) => candidate === role);
}

export function resolveCouncilStatementCharacter(
  npcRole: string,
  npcViews: readonly CampusNpcView[],
) {
  const authoritativeNpc = npcViews.find((npc) => npc.role === npcRole);
  if (authoritativeNpc?.character.trim()) {
    return authoritativeNpc.character;
  }
  return fallbackCharacterForRole(
    isGovernanceNpcRole(npcRole) ? npcRole : governanceNpcRoles[0],
  );
}
