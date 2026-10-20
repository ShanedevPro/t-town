import { campusMetricKeys, defaultCampusMetrics } from '../convex/campus/config';
import {
  buildCampusMetricRows,
  calculateCampusPrestigeIndex,
  campusMetricLabels,
} from './campusMetrics';

describe('campus metric display helpers', () => {
  test('defines labels for every campus metric key', () => {
    expect(Object.keys(campusMetricLabels).sort()).toEqual([...campusMetricKeys].sort());
  });

  test('builds all metric rows in stable order', () => {
    const rows = buildCampusMetricRows({
      academicPrestige: 10,
      researchPerformance: 20,
      teachingLearning: 30,
      graduateOutcomes: 40,
      globalEngagement: 50,
      innovationSocialImpact: 60,
      institutionalCapacity: 70,
      studentExperience: 80,
    });

    expect(rows.map((row) => row.key)).toEqual([...campusMetricKeys]);
    expect(rows.map((row) => row.value)).toEqual([10, 20, 30, 40, 50, 60, 70, 80]);
  });

  test('clamps display values to the campus metric range', () => {
    const rows = buildCampusMetricRows({
      academicPrestige: -10,
      researchPerformance: 110,
    });

    expect(rows.find((row) => row.key === 'academicPrestige')?.value).toBe(0);
    expect(rows.find((row) => row.key === 'researchPerformance')?.value).toBe(100);
  });

  test('handles missing metric values without crashing', () => {
    const rows = buildCampusMetricRows({});

    expect(rows).toHaveLength(campusMetricKeys.length);
    expect(rows.map((row) => row.value)).toEqual(
      campusMetricKeys.map((key) => defaultCampusMetrics[key]),
    );
  });

  test('converts old legacy metric input for display', () => {
    const rows = buildCampusMetricRows({
      researchImpact: 80,
      teachingQuality: 70,
      studentHappiness: 60,
      budgetHealth: 40,
      internationalReputation: 50,
    });

    expect(rows.find((row) => row.key === 'researchPerformance')?.value).toBe(80);
    expect(rows.find((row) => row.key === 'teachingLearning')?.value).toBe(70);
    expect(rows.find((row) => row.key === 'studentExperience')?.value).toBe(60);
    expect(rows.find((row) => row.key === 'institutionalCapacity')?.value).toBe(40);
    expect(rows.find((row) => row.key === 'globalEngagement')?.value).toBe(50);
  });

  test('calculates a stable campus prestige score for display', () => {
    expect(
      calculateCampusPrestigeIndex({
        academicPrestige: 70,
        researchPerformance: 80,
        teachingLearning: 60,
        graduateOutcomes: 50,
        globalEngagement: 40,
        innovationSocialImpact: 30,
        institutionalCapacity: 20,
        studentExperience: 10,
      }),
    ).toBe(53);
  });
});
