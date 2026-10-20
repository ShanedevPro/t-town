import { createGovernanceAgentSyncPlan } from './campus/agentRoster';
import type { UniversityLaunchStatus } from './campus/config';

export const INIT_BOOTSTRAP_VERSION = 2 as const;

export type GovernanceMetadataEntry = {
  playerId: string;
  governanceRole?: string;
  universityId?: string;
};

export type InitBootstrapPlan = {
  shouldSeedCampusTown: true;
  shouldCreateDefaultWorld: true;
  shouldSyncGovernanceAgents: boolean;
  initVersionToStore: typeof INIT_BOOTSTRAP_VERSION;
  syncPlan: ReturnType<typeof createGovernanceAgentSyncPlan>;
};

export function buildInitBootstrapPlan({
  existingAgentCount,
  targetAgentCount,
  worldInitVersion,
}: {
  existingAgentCount: number;
  targetAgentCount: number;
  worldInitVersion?: number;
}): InitBootstrapPlan {
  return {
    shouldSeedCampusTown: true,
    shouldCreateDefaultWorld: true,
    shouldSyncGovernanceAgents: worldInitVersion !== INIT_BOOTSTRAP_VERSION,
    initVersionToStore: INIT_BOOTSTRAP_VERSION,
    syncPlan: createGovernanceAgentSyncPlan(existingAgentCount, targetAgentCount),
  };
}

export function hasCompleteGovernanceMetadata({
  agentPlayerIds,
  playerDescriptions,
  expectedRoles,
  universityId,
}: {
  agentPlayerIds: readonly string[];
  playerDescriptions: readonly GovernanceMetadataEntry[];
  expectedRoles: readonly string[];
  universityId: string;
}) {
  const activeAgentIds = new Set(agentPlayerIds);
  const roles = new Set(
    playerDescriptions
      .filter(
        (description) =>
          activeAgentIds.has(description.playerId) &&
          description.universityId === universityId,
      )
      .map((description) => description.governanceRole)
      .filter((role): role is string => Boolean(role)),
  );
  return expectedRoles.every((role) => roles.has(role));
}

export function shouldInitializeWorldForLaunchStatus(status: UniversityLaunchStatus) {
  return status === 'beta' || status === 'open';
}
