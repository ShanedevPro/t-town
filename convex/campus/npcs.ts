import { ConvexError } from 'convex/values';
import { residentDescriptions, type CampusNpcDescription } from '../../data/campusResidents';
import {
  buildGovernanceNpcDescriptions,
  defaultUniversityNpcProfile,
  type GovernanceNpcDescription,
  type GovernanceNpcRole,
} from '../../data/governanceNpcs';
import {
  PKU_UNIVERSITY_ID,
  THU_UNIVERSITY_ID,
  pkuUniversityNpcProfile,
  thuUniversityNpcProfile,
} from './config';
import { buildThuNpcDefinition } from '../../data/thuNpcContext';

export function getGovernanceNpcDescriptionsForUniversity(
  universityId: string,
): GovernanceNpcDescription[] {
  if (universityId === THU_UNIVERSITY_ID) {
    const president = thuUniversityNpcProfile.presidentPersonaCandidates.find(
      (candidate) => candidate.id === thuUniversityNpcProfile.activePresidentPersonaId,
    );
    return buildGovernanceNpcDescriptions(thuUniversityNpcProfile).map((npc) => ({
      ...npc,
      ...buildThuNpcDefinition(npc.role, president),
    }));
  }
  if (universityId === PKU_UNIVERSITY_ID) {
    return buildGovernanceNpcDescriptions(pkuUniversityNpcProfile);
  }
  return buildGovernanceNpcDescriptions(defaultUniversityNpcProfile);
}

export function requireGovernanceNpcForUniversity(universityId: string, role: string) {
  const npc = getGovernanceNpcDescriptionsForUniversity(universityId).find(
    (description) => description.role === role,
  );
  if (!npc) {
    throw new Error(`Unknown NPC role: ${role}`);
  }
  return npc;
}

export function isGovernanceNpcRole(role: string): role is GovernanceNpcRole {
  return getGovernanceNpcDescriptionsForUniversity('default_town').some((npc) => npc.role === role);
}

/** Active roster is separate from legacy definitions used by historical records. */
export function getActiveCampusNpcs(universityId: string): CampusNpcDescription[] {
  return universityId === THU_UNIVERSITY_ID
    ? residentDescriptions()
    : getGovernanceNpcDescriptionsForUniversity(universityId);
}
export function requireActiveCampusNpc(universityId: string, role: string) {
  const npc = getActiveCampusNpcs(universityId).find((npc) => npc.role === role);
  if (!npc)
    throw new ConvexError({
      code: 'CHARACTER_RETIRED',
      message: 'This character is no longer available; reopen Contacts.',
    });
  return npc;
}
export function requireHistoricalCampusNpc(universityId: string, role: string) {
  return (
    getActiveCampusNpcs(universityId).find((npc) => npc.role === role) ??
    requireGovernanceNpcForUniversity(universityId, role)
  );
}
