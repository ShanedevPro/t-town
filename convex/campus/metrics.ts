import { campusMetricKeys, defaultCampusMetrics, type CampusMetricKey, type CampusMetrics } from './config';

export const legacyCampusMetricKeys = [
  'researchImpact',
  'teachingQuality',
  'studentHappiness',
  'campusPressure',
  'budgetHealth',
  'internationalReputation',
  'disciplineBalance',
] as const;

export type LegacyCampusMetricKey = (typeof legacyCampusMetricKeys)[number];
export type CampusMetricInput = Partial<
  Record<CampusMetricKey | LegacyCampusMetricKey, number | null | undefined>
>;

export const campusPrestigeIndexWeights: Record<CampusMetricKey, number> = {
  researchPerformance: 20,
  academicPrestige: 18,
  teachingLearning: 16,
  graduateOutcomes: 12,
  globalEngagement: 10,
  innovationSocialImpact: 10,
  institutionalCapacity: 8,
  studentExperience: 6,
};

export function clampCampusMetricValue(value: number | null | undefined): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return 0;
  }
  return Math.min(100, Math.max(0, value));
}

export function normalizeCampusMetrics(input: CampusMetricInput | null | undefined): CampusMetrics {
  const metrics = {} as CampusMetrics;
  const source = input ?? {};

  for (const key of campusMetricKeys) {
    metrics[key] = readMetric(source, key) ?? getLegacyFallback(source, key) ?? defaultCampusMetrics[key];
  }

  return metrics;
}

export function normalizeCampusMetricDelta(input: CampusMetricInput | null | undefined): CampusMetrics {
  const delta = {} as CampusMetrics;
  const source = input ?? {};

  for (const key of campusMetricKeys) {
    delta[key] = clampCampusMetricDelta(readFiniteMetric(source, key) ?? 0);
  }

  return delta;
}

export function calculateCampusPrestigeIndex(input: CampusMetricInput | null | undefined): number {
  const metrics = normalizeCampusMetrics(input);
  const weightedScore = campusMetricKeys.reduce(
    (score, key) => score + metrics[key] * campusPrestigeIndexWeights[key],
    0,
  );
  return clampCampusMetricValue(Math.round(weightedScore / 100));
}

function clampCampusMetricDelta(value: number) {
  return Math.max(-5, Math.min(5, value));
}

function getLegacyFallback(
  input: CampusMetricInput,
  key: CampusMetricKey,
): number | undefined {
  switch (key) {
    case 'academicPrestige':
      return averageDefined(readMetric(input, 'researchImpact'), readMetric(input, 'internationalReputation'));
    case 'researchPerformance':
      return readMetric(input, 'researchImpact');
    case 'teachingLearning':
      return readMetric(input, 'teachingQuality');
    case 'graduateOutcomes':
      return undefined;
    case 'globalEngagement':
      return readMetric(input, 'internationalReputation');
    case 'innovationSocialImpact':
      return averageDefined(readMetric(input, 'internationalReputation'), readMetric(input, 'budgetHealth'));
    case 'institutionalCapacity':
      return readMetric(input, 'budgetHealth');
    case 'studentExperience':
      return readMetric(input, 'studentHappiness');
  }
}

function readMetric(input: CampusMetricInput, key: CampusMetricKey | LegacyCampusMetricKey) {
  const value = readFiniteMetric(input, key);
  return value === undefined ? undefined : clampCampusMetricValue(value);
}

function readFiniteMetric(input: CampusMetricInput, key: CampusMetricKey | LegacyCampusMetricKey) {
  const value = input[key];
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

function averageDefined(...values: Array<number | undefined>) {
  const definedValues = values.filter((value): value is number => value !== undefined);
  if (definedValues.length === 0) {
    return undefined;
  }
  return definedValues.reduce((sum, value) => sum + value, 0) / definedValues.length;
}
