import type { CampusMetrics } from './config';

export type RankingSourceKind = 'world' | 'china';

export type UniversityRankingSources = {
  qsWorldRank2026: number;
  theWorldRank2026: number;
  arwuWorldRank2025: number;
  shanghaiChinaRank2025: number;
  sourceUrls?: readonly {
    label: string;
    url: string;
  }[];
};

export const rankingSnapshotMetricSeedMethod = 'ranking_snapshot_v1';

export const thuRankingSources: UniversityRankingSources = {
  qsWorldRank2026: 17,
  theWorldRank2026: 12,
  arwuWorldRank2025: 18,
  shanghaiChinaRank2025: 1,
  sourceUrls: [
    { label: 'QS World University Rankings 2026', url: 'https://www.topuniversities.com/qs-top-uni-wur' },
    {
      label: 'THE World University Rankings 2026',
      url: 'https://www.timeshighereducation.com/world-university-rankings/latest/world-ranking',
    },
    { label: 'ARWU 2025', url: 'https://www.shanghairanking.com/rankings/arwu/2025.html' },
    {
      label: 'ShanghaiRanking Best Chinese Universities 2025',
      url: 'https://www.shanghairanking.com/rankings/bcur/202511',
    },
  ],
};

export const pkuRankingSources: UniversityRankingSources = {
  qsWorldRank2026: 14,
  theWorldRank2026: 13,
  arwuWorldRank2025: 23,
  shanghaiChinaRank2025: 2,
  sourceUrls: thuRankingSources.sourceUrls,
};

type SourceScores = {
  qs: number;
  the: number;
  arwu: number;
  china: number;
};

type MetricWeights = Record<keyof SourceScores, number>;

const metricWeights: Record<keyof CampusMetrics, MetricWeights> = {
  academicPrestige: { qs: 35, the: 30, arwu: 25, china: 10 },
  researchPerformance: { qs: 20, the: 25, arwu: 45, china: 10 },
  teachingLearning: { qs: 20, the: 40, arwu: 10, china: 30 },
  graduateOutcomes: { qs: 45, the: 20, arwu: 10, china: 25 },
  globalEngagement: { qs: 45, the: 35, arwu: 10, china: 10 },
  innovationSocialImpact: { qs: 20, the: 25, arwu: 20, china: 35 },
  institutionalCapacity: { qs: 20, the: 25, arwu: 15, china: 40 },
  studentExperience: { qs: 20, the: 30, arwu: 15, china: 35 },
};

export function scoreRankingPosition(rank: number, kind: RankingSourceKind): number {
  assertRank(rank);

  if (kind === 'china') {
    return clampSeedMetric(Math.round(100 - (rank - 1) * 3), 80);
  }

  return clampSeedMetric(Math.round(100 - Math.log2(rank) * 3), 75);
}

export function buildInitialCampusMetricsFromRankings(
  sources: UniversityRankingSources,
): CampusMetrics {
  const scores: SourceScores = {
    qs: scoreRankingPosition(sources.qsWorldRank2026, 'world'),
    the: scoreRankingPosition(sources.theWorldRank2026, 'world'),
    arwu: scoreRankingPosition(sources.arwuWorldRank2025, 'world'),
    china: scoreRankingPosition(sources.shanghaiChinaRank2025, 'china'),
  };

  return {
    academicPrestige: weightedMetric(scores, metricWeights.academicPrestige),
    researchPerformance: weightedMetric(scores, metricWeights.researchPerformance),
    teachingLearning: weightedMetric(scores, metricWeights.teachingLearning),
    graduateOutcomes: weightedMetric(scores, metricWeights.graduateOutcomes),
    globalEngagement: weightedMetric(scores, metricWeights.globalEngagement),
    innovationSocialImpact: weightedMetric(scores, metricWeights.innovationSocialImpact),
    institutionalCapacity: weightedMetric(scores, metricWeights.institutionalCapacity),
    studentExperience: weightedMetric(scores, metricWeights.studentExperience),
  };
}

function weightedMetric(scores: SourceScores, weights: MetricWeights) {
  return clampSeedMetric(
    Math.round(
      (scores.qs * weights.qs +
        scores.the * weights.the +
        scores.arwu * weights.arwu +
        scores.china * weights.china) /
        100,
    ),
    0,
  );
}

function assertRank(rank: number) {
  if (!Number.isInteger(rank) || rank < 1) {
    throw new Error(`Ranking position must be a positive integer: ${rank}`);
  }
}

function clampSeedMetric(value: number, floor: number) {
  return Math.max(floor, Math.min(100, value));
}
