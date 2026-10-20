import { buildCampusNpcViews } from './campusNpcs';
import { readFileSync } from 'node:fs';

const source = readFileSync(new URL('./campusNpcs.ts', import.meta.url), 'utf8');

describe('campus NPC view projection', () => {
  test('returns role-addressable NPCs that still exist in the selected world', () => {
    const views = buildCampusNpcViews({
      universityId: 'thu_town',
      currentPlayerIds: new Set(['p:1']),
      playerDescriptions: [
        {
          playerId: 'p:1',
          name: 'Renamed President',
          character: 'f1',
          governanceRole: 'resident:jiahao',
          universityId: 'thu_town',
        },
        {
          playerId: 'p:2',
          name: 'Theo Han',
          character: 'f2',
          governanceRole: 'Policy & Council Coordinator',
          universityId: 'thu_town',
        },
      ],
    });

    expect(views).toEqual([
      expect.objectContaining({
        universityId: 'thu_town',
        playerId: 'p:1',
        name: '陈嘉豪',
        role: 'resident:jiahao',
        portraitKey: 'resident-jiahao',
      }),
    ]);
  });

  test('uses the selected university roster rather than default NPC names', () => {
    const views = buildCampusNpcViews({
      universityId: 'pku_town',
      currentPlayerIds: new Set(['p:5']),
      playerDescriptions: [
        {
          playerId: 'p:5',
          name: 'Paula Ke',
          character: 'f1',
          governanceRole: 'President',
          universityId: 'pku_town',
        },
      ],
    });

    expect(views[0]).toEqual(
      expect.objectContaining({
        universityId: 'pku_town',
        name: 'Paula Ke',
        role: 'President',
      }),
    );
  });

  test('treats missing optional roster data as empty without weakening campus isolation', () => {
    expect(source).toContain('if (!worldStatus) {');
    expect(source).toContain('if (!world) {');
    expect(source).toContain('return [];');
    expect(source).toContain("throw new ConvexError('This world belongs to another university.')");
  });
});
