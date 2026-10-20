import {
  buildInitBootstrapPlan,
  hasCompleteGovernanceMetadata,
  INIT_BOOTSTRAP_VERSION,
  shouldInitializeWorldForLaunchStatus,
} from './initBootstrap';
import { readFileSync } from 'node:fs';

const initSource = readFileSync(new URL('./init.ts', import.meta.url), 'utf8');

describe('init bootstrap plan', () => {
  test('first run seeds campus, creates the world, and queues governance sync', () => {
    expect(
      buildInitBootstrapPlan({
        existingAgentCount: 0,
        targetAgentCount: 9,
        worldInitVersion: undefined,
      }),
    ).toEqual({
      shouldSeedCampusTown: true,
      shouldCreateDefaultWorld: true,
      shouldSyncGovernanceAgents: true,
      initVersionToStore: INIT_BOOTSTRAP_VERSION,
      syncPlan: {
        existingAgentsToSync: 0,
        descriptionIndexesToCreate: [0, 1, 2, 3, 4, 5, 6, 7, 8],
      },
    });
  });

  test('second run skips governance sync once the version marker is stored', () => {
    expect(
      buildInitBootstrapPlan({
        existingAgentCount: 9,
        targetAgentCount: 9,
        worldInitVersion: INIT_BOOTSTRAP_VERSION,
      }),
    ).toEqual({
      shouldSeedCampusTown: true,
      shouldCreateDefaultWorld: true,
      shouldSyncGovernanceAgents: false,
      initVersionToStore: INIT_BOOTSTRAP_VERSION,
      syncPlan: {
        existingAgentsToSync: 9,
        descriptionIndexesToCreate: [],
      },
    });
  });

  test('requires every expected role to belong to an active agent in the same campus', () => {
    const base = {
      agentPlayerIds: ['player:1', 'player:2'],
      expectedRoles: ['President', 'Finance & Operations Officer'],
      universityId: 'thu',
    };
    expect(
      hasCompleteGovernanceMetadata({
        ...base,
        playerDescriptions: [
          {
            playerId: 'player:1',
            governanceRole: 'President',
            universityId: 'thu',
          },
          {
            playerId: 'player:2',
            governanceRole: 'Finance & Operations Officer',
            universityId: 'thu',
          },
        ],
      }),
    ).toBe(true);

    expect(
      hasCompleteGovernanceMetadata({
        ...base,
        playerDescriptions: [
          {
            playerId: 'player:1',
            governanceRole: 'President',
            universityId: 'thu',
          },
          {
            playerId: 'player:2',
            governanceRole: 'Finance & Operations Officer',
            universityId: 'pku',
          },
        ],
      }),
    ).toBe(false);
  });

  test('creates worlds only for beta or open campuses while retaining template data', () => {
    expect(shouldInitializeWorldForLaunchStatus('template')).toBe(false);
    expect(shouldInitializeWorldForLaunchStatus('locked')).toBe(false);
    expect(shouldInitializeWorldForLaunchStatus('beta')).toBe(true);
    expect(shouldInitializeWorldForLaunchStatus('open')).toBe(true);
    expect(initSource).toContain('internalMutation');
    expect(initSource).toContain('shouldInitializeWorldForLaunchStatus(candidate.launchStatus)');
    expect(initSource).not.toContain('const init = mutation');
  });
});
