import { defaultCampusMetrics } from './config';
import {
  calculateCampusPrestigeIndex,
  clampCampusMetricValue,
  normalizeCampusMetricDelta,
  normalizeCampusMetrics,
} from './metrics';

describe('Campus metric helpers', () => {
  test('clamps metric values to the campus metric range', () => {
    expect(clampCampusMetricValue(-10)).toBe(0);
    expect(clampCampusMetricValue(110)).toBe(100);
    expect(clampCampusMetricValue(42.4)).toBe(42.4);
    expect(clampCampusMetricValue(Number.NaN)).toBe(0);
  });

  test('normalizes missing canonical metrics from defaults', () => {
    expect(
      normalizeCampusMetrics({
        academicPrestige: 77,
      }),
    ).toEqual({
      ...defaultCampusMetrics,
      academicPrestige: 77,
    });
  });

  test('converts legacy seven-metric data safely', () => {
    expect(
      normalizeCampusMetrics({
        researchImpact: 80,
        teachingQuality: 70,
        studentHappiness: 60,
        campusPressure: 50,
        budgetHealth: 40,
        internationalReputation: 50,
        disciplineBalance: 90,
      }),
    ).toEqual({
      academicPrestige: 65,
      researchPerformance: 80,
      teachingLearning: 70,
      graduateOutcomes: defaultCampusMetrics.graduateOutcomes,
      globalEngagement: 50,
      innovationSocialImpact: 45,
      institutionalCapacity: 40,
      studentExperience: 60,
    });
  });

  test('prefers canonical values over legacy fallback values', () => {
    expect(
      normalizeCampusMetrics({
        academicPrestige: 88,
        researchImpact: 10,
        internationalReputation: 20,
      }).academicPrestige,
    ).toBe(88);
  });

  test('normalizes missing policy deltas to zero and clamps daily changes', () => {
    expect(
      normalizeCampusMetricDelta({
        academicPrestige: 12,
        researchPerformance: -12,
        teachingLearning: 2,
      }),
    ).toEqual({
      academicPrestige: 5,
      researchPerformance: -5,
      teachingLearning: 2,
      graduateOutcomes: 0,
      globalEngagement: 0,
      innovationSocialImpact: 0,
      institutionalCapacity: 0,
      studentExperience: 0,
    });
  });

  test('calculates the Campus Prestige Index from weighted canonical metrics', () => {
    const score = calculateCampusPrestigeIndex({
      academicPrestige: 70,
      researchPerformance: 80,
      teachingLearning: 60,
      graduateOutcomes: 50,
      globalEngagement: 40,
      innovationSocialImpact: 30,
      institutionalCapacity: 20,
      studentExperience: 10,
    });

    expect(score).toBe(53);
  });
});
