import {
  DEFAULT_UNIVERSITY_ID,
  defaultCampusMetrics,
  pkuUniversityTownConfig,
  thuUniversityTownConfig,
  defaultUniversityTownConfig,
} from './config';
import {
  getConfiguredUniversityTownConfig,
  listConfiguredUniversityTownConfigs,
  resolveUniversityId,
  toUniversityTownSeedDocument,
  universityTownConfigs,
} from './universityRegistry';

describe('Campus Towns university registry', () => {
  test('registers default_town, thu_town, and pku_town', () => {
    expect(universityTownConfigs.map((config) => config.universityId)).toEqual([
      DEFAULT_UNIVERSITY_ID,
      'thu_town',
      'pku_town',
    ]);
    expect(universityTownConfigs[0]).toBe(defaultUniversityTownConfig);
    expect(universityTownConfigs[1]).toBe(thuUniversityTownConfig);
    expect(universityTownConfigs[2]).toBe(pkuUniversityTownConfig);
  });

  test('keeps configured university ids unique', () => {
    const ids = universityTownConfigs.map((config) => config.universityId);

    expect(ids).toHaveLength(new Set(ids).size);
  });

  test('resolves missing or blank ids to default_town', () => {
    expect(resolveUniversityId()).toBe(DEFAULT_UNIVERSITY_ID);
    expect(resolveUniversityId('')).toBe(DEFAULT_UNIVERSITY_ID);
    expect(resolveUniversityId('   ')).toBe(DEFAULT_UNIVERSITY_ID);
    expect(resolveUniversityId(' default_town ')).toBe(DEFAULT_UNIVERSITY_ID);
  });

  test('normalizes old hyphenated campus ids to canonical underscore ids', () => {
    expect(resolveUniversityId('thu-town')).toBe('thu_town');
    expect(resolveUniversityId('pku-town')).toBe('pku_town');
  });

  test('returns configured town configs without inventing unknown towns', () => {
    expect(getConfiguredUniversityTownConfig(DEFAULT_UNIVERSITY_ID)).toBe(defaultUniversityTownConfig);
    expect(getConfiguredUniversityTownConfig('thu_town')).toBe(thuUniversityTownConfig);
    expect(getConfiguredUniversityTownConfig('pku_town')).toBe(pkuUniversityTownConfig);
    expect(getConfiguredUniversityTownConfig('thu-town')).toBe(thuUniversityTownConfig);
    expect(getConfiguredUniversityTownConfig('pku-town')).toBe(pkuUniversityTownConfig);
    expect(getConfiguredUniversityTownConfig('unknown_town')).toBeNull();
    expect(listConfiguredUniversityTownConfigs()).toEqual([
      defaultUniversityTownConfig,
      thuUniversityTownConfig,
      pkuUniversityTownConfig,
    ]);
  });

  test('builds seed documents with metrics, NPC archetypes, and president persona metadata', () => {
    const now = 1778075000000;
    const seedDocument = toUniversityTownSeedDocument(defaultUniversityTownConfig, now);

    expect(seedDocument).toMatchObject({
      universityId: DEFAULT_UNIVERSITY_ID,
      displayName: 'Default University Town',
      shortName: 'Default Town',
      launchStatus: 'template',
      initialMetrics: defaultCampusMetrics,
      activePresidentPersonaId: 'balanced_university_steward',
      createdAt: now,
      updatedAt: now,
    });
    expect(seedDocument.npcArchetypes).toHaveLength(
      defaultUniversityTownConfig.npcArchetypes.length,
    );
    expect(seedDocument.npcArchetypes[0]).not.toBe(defaultUniversityTownConfig.npcArchetypes[0]);
    expect(seedDocument.presidentPersonaCandidates?.[0]).toMatchObject({
      id: 'balanced_university_steward',
      sourceType: 'fictional_default',
    });
  });

  test('builds seed documents with ranking source metadata when present', () => {
    const seedDocument = toUniversityTownSeedDocument(thuUniversityTownConfig, 1778075000000);

    expect(seedDocument).toMatchObject({
      universityId: 'thu_town',
      displayName: 'Tsinghua University Town',
      launchStatus: 'beta',
      metricSeedMethod: 'ranking_snapshot_v1',
      aliases: expect.arrayContaining(['thu-town']),
      rankingSources: {
        qsWorldRank2026: 17,
        theWorldRank2026: 12,
        arwuWorldRank2025: 18,
        shanghaiChinaRank2025: 1,
      },
    });
  });
});
