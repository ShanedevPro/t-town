import { getGovernanceNpcDescriptionsForUniversity } from './npcs';
import { PKU_UNIVERSITY_ID, THU_UNIVERSITY_ID } from './config';

describe('university NPC rosters', () => {
  test('uses THU fictional NPC names for thu_town', () => {
    const npcs = getGovernanceNpcDescriptionsForUniversity(THU_UNIVERSITY_ID);

    expect(npcs.find((npc) => npc.role === 'President')?.name).toBe('Tessa Hua');
  });

  test('uses PKU fictional NPC names for pku_town', () => {
    const npcs = getGovernanceNpcDescriptionsForUniversity(PKU_UNIVERSITY_ID);

    expect(npcs.find((npc) => npc.role === 'President')?.name).toBe('Paula Ke');
  });

  test('falls back to default roster for default town', () => {
    const npcs = getGovernanceNpcDescriptionsForUniversity('default_town');

    expect(npcs).toHaveLength(9);
  });
});
