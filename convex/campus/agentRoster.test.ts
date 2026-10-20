import { createGovernanceAgentSyncPlan } from './agentRoster';

describe('governance agent roster sync plan', () => {
  test('creates all governance NPCs for an empty world', () => {
    expect(createGovernanceAgentSyncPlan(0, 9)).toEqual({
      existingAgentsToSync: 0,
      descriptionIndexesToCreate: [0, 1, 2, 3, 4, 5, 6, 7, 8],
    });
  });

  test('keeps existing agents and creates missing governance NPCs', () => {
    expect(createGovernanceAgentSyncPlan(5, 9)).toEqual({
      existingAgentsToSync: 5,
      descriptionIndexesToCreate: [5, 6, 7, 8],
    });
  });

  test('does not create extra agents once the governance roster is full', () => {
    expect(createGovernanceAgentSyncPlan(12, 9)).toEqual({
      existingAgentsToSync: 9,
      descriptionIndexesToCreate: [],
    });
  });
});
