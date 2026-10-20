import { Descriptions } from '../../data/characters';
import { Id } from '../_generated/dataModel';
import { DatabaseReader } from '../_generated/server';

export function createGovernanceAgentSyncPlan(
  existingAgentCount: number,
  targetAgentCount = Descriptions.length,
) {
  const existingAgentsToSync = Math.min(existingAgentCount, targetAgentCount);
  const descriptionIndexesToCreate = [];

  for (let i = existingAgentCount; i < targetAgentCount; i++) {
    descriptionIndexesToCreate.push(i % Descriptions.length);
  }

  return {
    existingAgentsToSync,
    descriptionIndexesToCreate,
  };
}

export async function getGovernanceAgentSyncPlan(
  db: DatabaseReader,
  worldId: Id<'worlds'>,
  targetAgentCount = Descriptions.length,
) {
  const world = await db.get(worldId);
  if (!world) {
    throw new Error(`Invalid world ID: ${worldId}`);
  }

  return createGovernanceAgentSyncPlan(world.agents.length, targetAgentCount);
}
