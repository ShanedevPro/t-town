import type {
  CampusMetrics,
  UniversityLaunchStatus,
} from './config';
import {
  calculateCampusPrestigeIndex,
  normalizeCampusMetrics,
  type CampusMetricInput,
} from './metrics';

export type CampusRankingTown = {
  universityId: string;
  displayName: string;
  shortName: string;
  launchStatus?: UniversityLaunchStatus | string;
  initialMetrics: CampusMetricInput;
  rankingSources?: {
    qsWorldRank2026: number;
    theWorldRank2026: number;
    arwuWorldRank2025: number;
    shanghaiChinaRank2025: number;
    sourceUrls?: Array<{ label: string; url: string }>;
  };
};

export type CampusRankingState = CampusMetricInput & {
  universityId: string;
};

export type CampusRankingRow = {
  rank: number;
  universityId: string;
  displayName: string;
  shortName: string;
  launchStatus: 'beta' | 'open';
  prestigeScore: number;
  metrics: CampusMetrics;
  rankingSources?: CampusRankingTown['rankingSources'];
};

export function buildCampusRanking({
  towns,
  campusStates,
}: {
  towns: CampusRankingTown[];
  campusStates: CampusRankingState[];
}): { rows: CampusRankingRow[] } {
  const stateByUniversity = new Map(campusStates.map((state) => [state.universityId, state]));
  const rows = towns
    .filter((town): town is CampusRankingTown & { launchStatus: 'beta' | 'open' } =>
      town.launchStatus === 'beta' || town.launchStatus === 'open',
    )
    .map((town) => {
      const metrics = normalizeCampusMetrics(
        stateByUniversity.get(town.universityId) ?? town.initialMetrics,
      );
      return {
        rank: 0,
        universityId: town.universityId,
        displayName: town.displayName,
        shortName: town.shortName,
        launchStatus: town.launchStatus,
        prestigeScore: calculateCampusPrestigeIndex(metrics),
        metrics,
        ...(town.rankingSources ? { rankingSources: town.rankingSources } : {}),
      };
    })
    .sort(
      (a, b) =>
        b.prestigeScore - a.prestigeScore ||
        a.shortName.localeCompare(b.shortName) ||
        a.universityId.localeCompare(b.universityId),
    );

  return {
    rows: rows.map((row, index) => ({
      ...row,
      rank: index + 1,
    })),
  };
}
