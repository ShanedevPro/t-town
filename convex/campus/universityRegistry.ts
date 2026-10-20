import {
  DEFAULT_UNIVERSITY_ID,
  defaultUniversityTownConfig,
  pkuUniversityTownConfig,
  thuUniversityTownConfig,
  type UniversityTownConfig,
} from './config';

export const universityTownConfigs: readonly UniversityTownConfig[] = [
  defaultUniversityTownConfig,
  thuUniversityTownConfig,
  pkuUniversityTownConfig,
];

export function resolveUniversityId(universityId?: string) {
  const candidate = universityId?.trim();
  if (!candidate) {
    return DEFAULT_UNIVERSITY_ID;
  }

  const configuredTown = universityTownConfigs.find(
    (config) => config.universityId === candidate || config.aliases?.includes(candidate),
  );
  return configuredTown?.universityId ?? candidate;
}

export function getConfiguredUniversityTownConfig(universityId?: string): UniversityTownConfig | null {
  const resolvedUniversityId = resolveUniversityId(universityId);
  return (
    universityTownConfigs.find((config) => config.universityId === resolvedUniversityId) ?? null
  );
}

export function listConfiguredUniversityTownConfigs(): UniversityTownConfig[] {
  return [...universityTownConfigs];
}

export function toUniversityTownSeedDocument(config: UniversityTownConfig, now: number) {
  return {
    universityId: config.universityId,
    displayName: config.displayName,
    shortName: config.shortName,
    launchStatus: config.launchStatus,
    firstNameInitial: config.firstNameInitial,
    lastNameInitial: config.lastNameInitial,
    themeColor: config.themeColor,
    cultureProfile: config.cultureProfile,
    strengths: [...config.strengths],
    weaknesses: [...config.weaknesses],
    initialMetrics: { ...config.initialMetrics },
    ...(config.aliases ? { aliases: [...config.aliases] } : {}),
    ...(config.metricSeedMethod ? { metricSeedMethod: config.metricSeedMethod } : {}),
    ...(config.rankingSources
      ? {
          rankingSources: {
            qsWorldRank2026: config.rankingSources.qsWorldRank2026,
            theWorldRank2026: config.rankingSources.theWorldRank2026,
            arwuWorldRank2025: config.rankingSources.arwuWorldRank2025,
            shanghaiChinaRank2025: config.rankingSources.shanghaiChinaRank2025,
            ...(config.rankingSources.sourceUrls
              ? {
                  sourceUrls: config.rankingSources.sourceUrls.map((source) => ({
                    label: source.label,
                    url: source.url,
                  })),
                }
              : {}),
          },
        }
      : {}),
    npcArchetypes: config.npcArchetypes.map((archetype) => ({
      role: archetype.role,
      governanceDimension: archetype.governanceDimension,
      responsibilities: [...archetype.responsibilities],
      boundaries: [...archetype.boundaries],
      issueCategories: [...archetype.issueCategories],
      relatedMetrics: [...archetype.relatedMetrics],
      speakingStyle: archetype.speakingStyle,
      councilBehavior: archetype.councilBehavior,
      typicalQuestion: archetype.typicalQuestion,
    })),
    activePresidentPersonaId: config.activePresidentPersonaId,
    presidentPersonaCandidates: config.presidentPersonaCandidates.map((candidate) => ({
      id: candidate.id,
      displayName: candidate.displayName,
      sourceType: candidate.sourceType,
      description: candidate.description,
      decisionHeuristics: [...candidate.decisionHeuristics],
      speakingStyle: candidate.speakingStyle,
      sourceNotes: [...candidate.sourceNotes],
    })),
    createdAt: now,
    updatedAt: now,
  };
}
