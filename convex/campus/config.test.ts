import {
  DEFAULT_UNIVERSITY_ID,
  campusMetricKeys,
  defaultCampusMetrics,
  defaultUniversityTownConfig,
  disciplineFactions,
  governanceNpcArchetypes,
  isUniversityOpenForEntry,
  openCampusUniversityIds,
  pkuUniversityTownConfig,
  thuUniversityTownConfig,
} from './config';
import { universityTownConfigs } from './universityRegistry';

describe('Campus Towns config', () => {
  const canonicalMetricKeys = [
    'academicPrestige',
    'researchPerformance',
    'teachingLearning',
    'graduateOutcomes',
    'globalEngagement',
    'innovationSocialImpact',
    'institutionalCapacity',
    'studentExperience',
  ];

  test('uses the default university town id', () => {
    expect(DEFAULT_UNIVERSITY_ID).toBe('default_town');
    expect(defaultUniversityTownConfig.universityId).toBe(DEFAULT_UNIVERSITY_ID);
  });

  test('defines the canonical positive campus metrics', () => {
    expect(campusMetricKeys).toEqual(canonicalMetricKeys);
    expect(campusMetricKeys).toHaveLength(8);
    expect(campusMetricKeys).not.toContain('campusPressure');
  });

  test('defines every campus metric within bounds', () => {
    expect(Object.keys(defaultCampusMetrics).sort()).toEqual([...campusMetricKeys].sort());

    for (const metricKey of campusMetricKeys) {
      const value = defaultCampusMetrics[metricKey];
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThanOrEqual(100);
    }
  });

  test('defines unique discipline factions', () => {
    const ids = disciplineFactions.map((faction) => faction.id);

    expect(ids).toHaveLength(new Set(ids).size);
    expect(ids).toContain('engineering_information');
    expect(ids).toContain('architecture_design_arts');
  });

  test('defines unique governance NPC archetype roles', () => {
    const roles = governanceNpcArchetypes.map((archetype) => archetype.role);

    expect(roles).toHaveLength(new Set(roles).size);
    expect(roles).toContain('President');
    expect(roles).toContain('Finance & Operations Officer');
  });

  test('defines a valid default president persona hook', () => {
    const candidates = defaultUniversityTownConfig.presidentPersonaCandidates;

    expect(defaultUniversityTownConfig.activePresidentPersonaId).toBe(
      'balanced_university_steward',
    );
    expect(candidates).toHaveLength(1);
    expect(candidates[0]).toMatchObject({
      id: 'balanced_university_steward',
      displayName: 'Balanced University Steward',
      sourceType: 'fictional_default',
    });
    expect(candidates[0].decisionHeuristics.length).toBeGreaterThan(0);
    expect(candidates[0].speakingStyle).toBeTruthy();
  });

  test('registers default, THU, and PKU university configs', () => {
    expect(universityTownConfigs).toEqual([
      defaultUniversityTownConfig,
      thuUniversityTownConfig,
      pkuUniversityTownConfig,
    ]);
  });

  test('keeps THU in beta while PKU is locked for a future release', () => {
    expect(defaultUniversityTownConfig.launchStatus).toBe('template');
    expect(thuUniversityTownConfig.launchStatus).toBe('beta');
    expect(pkuUniversityTownConfig.launchStatus).toBe('locked');
    expect(openCampusUniversityIds).toEqual(['thu_town']);
    expect(isUniversityOpenForEntry('thu_town')).toBe(true);
    expect(isUniversityOpenForEntry('pku_town')).toBe(false);
  });

  test.each([
    {
      config: thuUniversityTownConfig,
      universityId: 'thu_town',
      displayName: 'Tsinghua University Town',
    },
    {
      config: pkuUniversityTownConfig,
      universityId: 'pku_town',
      displayName: 'Peking University Town',
    },
  ])(
    'defines a complete seeded university town config for $universityId',
    ({ config, universityId, displayName }) => {
      expect(config).toMatchObject({
        universityId,
        displayName,
        metricSeedMethod: 'ranking_snapshot_v1',
        launchStatus: universityId === 'thu_town' ? 'beta' : 'locked',
      });
      expect(config.npcArchetypes).toHaveLength(9);
      expect(config.presidentPersonaCandidates.length).toBeGreaterThan(0);
      expect(
        config.presidentPersonaCandidates.some(
          (candidate) => candidate.id === config.activePresidentPersonaId,
        ),
      ).toBe(true);
      expect(config.rankingSources).toEqual(
        expect.objectContaining({
          qsWorldRank2026: expect.any(Number),
          theWorldRank2026: expect.any(Number),
          arwuWorldRank2025: expect.any(Number),
          shanghaiChinaRank2025: expect.any(Number),
        }),
      );
      expect(Object.keys(config.initialMetrics).sort()).toEqual([...campusMetricKeys].sort());
      for (const value of Object.values(config.initialMetrics)) {
        expect(value).toBeGreaterThanOrEqual(0);
        expect(value).toBeLessThanOrEqual(100);
      }
    },
  );
});
