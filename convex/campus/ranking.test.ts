import { campusMetricKeys, type CampusMetrics } from './config';
import { buildCampusRanking } from './ranking';

function metrics(value: number): CampusMetrics {
  return Object.fromEntries(campusMetricKeys.map((key) => [key, value])) as CampusMetrics;
}

describe('Campus game ranking', () => {
  test('ranks only open and beta towns by current Campus Prestige Index', () => {
    const ranking = buildCampusRanking({
      towns: [
        {
          universityId: 'default_town',
          displayName: 'Default University Town',
          shortName: 'Default Town',
          launchStatus: 'template',
          initialMetrics: metrics(100),
        },
        {
          universityId: 'thu_town',
          displayName: 'Tsinghua University Town',
          shortName: 'THU Town',
          launchStatus: 'beta',
          initialMetrics: metrics(70),
          rankingSources: {
            qsWorldRank2026: 17,
            theWorldRank2026: 12,
            arwuWorldRank2025: 18,
            shanghaiChinaRank2025: 1,
          },
        },
        {
          universityId: 'pku_town',
          displayName: 'Peking University Town',
          shortName: 'PKU Town',
          launchStatus: 'open',
          initialMetrics: metrics(80),
        },
        {
          universityId: 'locked_town',
          displayName: 'Locked Town',
          shortName: 'Locked',
          launchStatus: 'locked',
          initialMetrics: metrics(99),
        },
      ],
      campusStates: [
        {
          universityId: 'thu_town',
          ...metrics(90),
        },
      ],
    });

    expect(ranking.rows).toEqual([
      expect.objectContaining({
        rank: 1,
        universityId: 'thu_town',
        launchStatus: 'beta',
        prestigeScore: 90,
        rankingSources: expect.objectContaining({ qsWorldRank2026: 17 }),
      }),
      expect.objectContaining({
        rank: 2,
        universityId: 'pku_town',
        launchStatus: 'open',
        prestigeScore: 80,
      }),
    ]);
    expect(ranking.rows.map((row) => row.universityId)).not.toContain('default_town');
    expect(ranking.rows.map((row) => row.universityId)).not.toContain('locked_town');
  });

  test('uses stable school names to break equal prestige ties', () => {
    const ranking = buildCampusRanking({
      towns: [
        {
          universityId: 'z_town',
          displayName: 'Z Town',
          shortName: 'Z Town',
          launchStatus: 'beta',
          initialMetrics: metrics(70),
        },
        {
          universityId: 'a_town',
          displayName: 'A Town',
          shortName: 'A Town',
          launchStatus: 'beta',
          initialMetrics: metrics(70),
        },
      ],
      campusStates: [],
    });

    expect(ranking.rows.map((row) => row.universityId)).toEqual(['a_town', 'z_town']);
  });
});
