import { campusMetricKeys } from './config';
import {
  buildInitialCampusMetricsFromRankings,
  scoreRankingPosition,
  thuRankingSources,
  pkuRankingSources,
} from './metricSeeds';

describe('campus metric seed generation', () => {
  test('converts better rank positions into higher scores', () => {
    expect(scoreRankingPosition(1, 'world')).toBeGreaterThan(scoreRankingPosition(20, 'world'));
    expect(scoreRankingPosition(1, 'china')).toBeGreaterThan(scoreRankingPosition(2, 'china'));
  });

  test('generates deterministic THU initial metrics from source rankings', () => {
    expect(buildInitialCampusMetricsFromRankings(thuRankingSources)).toEqual({
      academicPrestige: 89,
      researchPerformance: 89,
      teachingLearning: 92,
      graduateOutcomes: 91,
      globalEngagement: 89,
      innovationSocialImpact: 92,
      institutionalCapacity: 93,
      studentExperience: 92,
    });
  });

  test('generates deterministic PKU initial metrics from source rankings', () => {
    expect(buildInitialCampusMetricsFromRankings(pkuRankingSources)).toEqual({
      academicPrestige: 89,
      researchPerformance: 88,
      teachingLearning: 91,
      graduateOutcomes: 91,
      globalEngagement: 90,
      innovationSocialImpact: 91,
      institutionalCapacity: 92,
      studentExperience: 91,
    });
  });

  test('always returns exactly the canonical campus metric keys', () => {
    const metrics = buildInitialCampusMetricsFromRankings({
      qsWorldRank2026: 17,
      theWorldRank2026: 12,
      arwuWorldRank2025: 18,
      shanghaiChinaRank2025: 1,
      manualMetricsOverride: {
        academicPrestige: 1,
      },
    } as any);

    expect(Object.keys(metrics).sort()).toEqual([...campusMetricKeys].sort());
    expect(metrics.academicPrestige).toBe(89);
  });
});
