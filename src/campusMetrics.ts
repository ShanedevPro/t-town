import { campusMetricKeys, type CampusMetricKey } from '../convex/campus/config';
import {
  calculateCampusPrestigeIndex as calculateCampusPrestigeIndexValue,
  clampCampusMetricValue,
  normalizeCampusMetrics,
  type CampusMetricInput,
} from '../convex/campus/metrics';

export type CampusMetricRow = {
  key: CampusMetricKey;
  label: string;
  value: number;
};

export const campusMetricLabels = {
  academicPrestige: 'Academic Prestige',
  researchPerformance: 'Research Performance',
  teachingLearning: 'Teaching & Learning',
  graduateOutcomes: 'Graduate Outcomes',
  globalEngagement: 'Global Engagement',
  innovationSocialImpact: 'Innovation & Social Impact',
  institutionalCapacity: 'Institutional Capacity',
  studentExperience: 'Student Experience',
} satisfies Record<CampusMetricKey, string>;

export { calculateCampusPrestigeIndexValue as calculateCampusPrestigeIndex, clampCampusMetricValue };

export function buildCampusMetricRows(metrics: CampusMetricInput | null | undefined): CampusMetricRow[] {
  const normalizedMetrics = normalizeCampusMetrics(metrics);
  return campusMetricKeys.map((key) => ({
    key,
    label: campusMetricLabels[key],
    value: clampCampusMetricValue(normalizedMetrics[key]),
  }));
}
