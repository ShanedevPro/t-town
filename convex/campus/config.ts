import { npcAppearanceByRole } from '../../data/characterCatalog';
import {
  defaultUniversityNpcProfile,
  governanceNpcArchetypeTemplates,
  type GovernanceNpcRole,
  type PresidentPersonaCandidate,
  type UniversityNpcProfile,
} from '../../data/governanceNpcs';
import {
  buildInitialCampusMetricsFromRankings,
  pkuRankingSources,
  rankingSnapshotMetricSeedMethod,
  thuRankingSources,
  type UniversityRankingSources,
} from './metricSeeds';

export const DEFAULT_UNIVERSITY_ID = 'default_town';
export const THU_UNIVERSITY_ID = 'thu_town';
export const PKU_UNIVERSITY_ID = 'pku_town';

export const universityLaunchStatuses = ['template', 'beta', 'open', 'locked'] as const;
export type UniversityLaunchStatus = (typeof universityLaunchStatuses)[number];

export const universityLaunchStatusById = {
  [DEFAULT_UNIVERSITY_ID]: 'template',
  [THU_UNIVERSITY_ID]: 'beta',
  [PKU_UNIVERSITY_ID]: 'locked',
} as const satisfies Record<string, UniversityLaunchStatus>;

const openUniversityLaunchStatuses: readonly UniversityLaunchStatus[] = ['beta', 'open'];

export function getUniversityLaunchStatus(universityId: string): UniversityLaunchStatus | undefined {
  return universityLaunchStatusById[
    universityId as keyof typeof universityLaunchStatusById
  ];
}

export function isUniversityOpenForEntry(universityId: string) {
  const launchStatus = getUniversityLaunchStatus(universityId);
  return Boolean(launchStatus && openUniversityLaunchStatuses.includes(launchStatus));
}

export const openCampusUniversityIds = Object.keys(universityLaunchStatusById).filter(
  isUniversityOpenForEntry,
);

export const campusMetricKeys = [
  'academicPrestige',
  'researchPerformance',
  'teachingLearning',
  'graduateOutcomes',
  'globalEngagement',
  'innovationSocialImpact',
  'institutionalCapacity',
  'studentExperience',
] as const;

export type CampusMetricKey = (typeof campusMetricKeys)[number];
export type CampusMetrics = Record<CampusMetricKey, number>;

export const defaultCampusMetrics: CampusMetrics = {
  academicPrestige: 58,
  researchPerformance: 60,
  teachingLearning: 60,
  graduateOutcomes: 60,
  globalEngagement: 55,
  innovationSocialImpact: 58,
  institutionalCapacity: 60,
  studentExperience: 60,
};

export const disciplineFactions = [
  { id: 'unspecified', displayName: 'Unspecified' },
  {
    id: 'engineering_information',
    displayName: 'Engineering & Information',
  },
  {
    id: 'fundamental_sciences',
    displayName: 'Fundamental Sciences',
  },
  {
    id: 'life_medicine',
    displayName: 'Life & Medicine',
  },
  {
    id: 'humanities_philosophy_history',
    displayName: 'Humanities, Philosophy & History',
  },
  {
    id: 'social_sciences_law_governance',
    displayName: 'Social Sciences, Law & Governance',
  },
  {
    id: 'economics_management_industry',
    displayName: 'Economics, Management & Industry',
  },
  {
    id: 'architecture_design_arts',
    displayName: 'Architecture, Design & Arts',
  },
] as const;

export const governanceNpcArchetypes = governanceNpcArchetypeTemplates.map((template) => ({
  role: template.role,
  governanceDimension: template.governanceDimension,
  responsibilities: [...template.responsibilities],
  boundaries: [...template.boundaries],
  issueCategories: [...template.issueCategories],
  relatedMetrics: [...template.relatedMetrics],
  speakingStyle: template.speakingStyle,
  councilBehavior: template.councilBehavior,
  typicalQuestion: template.typicalQuestion,
}));

export type UniversityTownConfig = {
  universityId: string;
  displayName: string;
  shortName: string;
  launchStatus: UniversityLaunchStatus;
  firstNameInitial: string;
  lastNameInitial: string;
  themeColor: string;
  cultureProfile: string;
  strengths: readonly string[];
  weaknesses: readonly string[];
  initialMetrics: CampusMetrics;
  npcArchetypes: readonly (typeof governanceNpcArchetypes)[number][];
  activePresidentPersonaId: string;
  presidentPersonaCandidates: readonly PresidentPersonaCandidate[];
  aliases?: readonly string[];
  metricSeedMethod?: typeof rankingSnapshotMetricSeedMethod;
  rankingSources?: UniversityRankingSources;
};

const defaultCharacterByRole = npcAppearanceByRole as Record<GovernanceNpcRole, string>;

const thuPresidentPersonaCandidate: PresidentPersonaCandidate = {
  id: 'tsinghua_pragmatic_steward',
  displayName: 'Tsinghua Pragmatic Steward',
  sourceType: 'fictional_default',
  description:
    'A fictional president persona for Tsinghua University Town that values engineering rigor, public responsibility, research ambition, and disciplined implementation.',
  decisionHeuristics: [
    'Prefer policies that combine academic quality with practical implementation capacity.',
    'Protect student development from excessive performance pressure.',
    'Use pilots when a proposal is promising but operationally demanding.',
  ],
  speakingStyle: 'precise, pragmatic, institution-minded, and concise',
  sourceNotes: [
    'Fictional Campus Towns persona for THU-style gameplay.',
    'Not based on a current or historical real university leader.',
  ],
};

const pkuPresidentPersonaCandidate: PresidentPersonaCandidate = {
  id: 'peking_humanistic_steward',
  displayName: 'Peking Humanistic Steward',
  sourceType: 'fictional_default',
  description:
    'A fictional president persona for Peking University Town that values broad scholarship, intellectual openness, student formation, and institutional balance.',
  decisionHeuristics: [
    'Prefer policies that preserve academic breadth while improving student outcomes.',
    'Ask whether reforms strengthen intellectual life, not only measurable output.',
    'Use deliberation and phased adoption when campus values are in tension.',
  ],
  speakingStyle: 'reflective, principled, balanced, and concise',
  sourceNotes: [
    'Fictional Campus Towns persona for PKU-style gameplay.',
    'Not based on a current or historical real university leader.',
  ],
};

export const thuUniversityNpcProfile: UniversityNpcProfile = {
  universityId: THU_UNIVERSITY_ID,
  displayName: 'Tsinghua University Town',
  shortName: 'THU Town',
  namesByRole: {
    President: 'Tessa Hua',
    'Policy & Council Coordinator': 'Theo Han',
    'Discipline Strategy Officer': 'Tian He',
    'Talent Cultivation Officer': 'Tara Hong',
    'Research & Academic Quality Officer': 'Tao Huang',
    'Student Development & Campus Life Officer': 'Tina Hui',
    'Faculty & Staff Representative': 'Tristan Hu',
    'Finance & Operations Officer': 'Teresa Huo',
    'External Cooperation Officer': 'Tony He',
  },
  characterByRole: defaultCharacterByRole,
  activePresidentPersonaId: thuPresidentPersonaCandidate.id,
  presidentPersonaCandidates: [thuPresidentPersonaCandidate],
};

export const pkuUniversityNpcProfile: UniversityNpcProfile = {
  universityId: PKU_UNIVERSITY_ID,
  displayName: 'Peking University Town',
  shortName: 'PKU Town',
  namesByRole: {
    President: 'Paula Ke',
    'Policy & Council Coordinator': 'Perry Kong',
    'Discipline Strategy Officer': 'Phoebe Kang',
    'Talent Cultivation Officer': 'Peter Kuang',
    'Research & Academic Quality Officer': 'Priya Kao',
    'Student Development & Campus Life Officer': 'Pearl Kuo',
    'Faculty & Staff Representative': 'Parker Kun',
    'Finance & Operations Officer': 'Penny Kang',
    'External Cooperation Officer': 'Philip Ke',
  },
  characterByRole: defaultCharacterByRole,
  activePresidentPersonaId: pkuPresidentPersonaCandidate.id,
  presidentPersonaCandidates: [pkuPresidentPersonaCandidate],
};

export const defaultUniversityTownConfig = {
  universityId: DEFAULT_UNIVERSITY_ID,
  displayName: 'Default University Town',
  shortName: 'Default Town',
  launchStatus: universityLaunchStatusById[DEFAULT_UNIVERSITY_ID],
  firstNameInitial: 'A',
  lastNameInitial: 'U',
  themeColor: 'purple',
  cultureProfile: 'balanced, general-purpose, academically diverse',
  strengths: ['balanced_teaching', 'general_research'],
  weaknesses: ['unclear_identity'],
  initialMetrics: defaultCampusMetrics,
  npcArchetypes: governanceNpcArchetypes,
  activePresidentPersonaId: defaultUniversityNpcProfile.activePresidentPersonaId,
  presidentPersonaCandidates: defaultUniversityNpcProfile.presidentPersonaCandidates,
} satisfies UniversityTownConfig;

export const thuUniversityTownConfig = {
  universityId: THU_UNIVERSITY_ID,
  displayName: 'Tsinghua University Town',
  shortName: 'THU Town',
  launchStatus: universityLaunchStatusById[THU_UNIVERSITY_ID],
  firstNameInitial: 'T',
  lastNameInitial: 'H',
  themeColor: 'violet',
  cultureProfile:
    'research-intensive, engineering-forward, public-service minded, disciplined, and implementation-oriented',
  strengths: ['engineering_information', 'research_platforms', 'public_service', 'industry_translation'],
  weaknesses: ['student_pressure', 'resource_competition', 'execution_workload'],
  initialMetrics: buildInitialCampusMetricsFromRankings(thuRankingSources),
  npcArchetypes: governanceNpcArchetypes,
  activePresidentPersonaId: thuUniversityNpcProfile.activePresidentPersonaId,
  presidentPersonaCandidates: thuUniversityNpcProfile.presidentPersonaCandidates,
  aliases: ['thu-town', 'thu'],
  metricSeedMethod: rankingSnapshotMetricSeedMethod,
  rankingSources: thuRankingSources,
} satisfies UniversityTownConfig;

export const pkuUniversityTownConfig = {
  universityId: PKU_UNIVERSITY_ID,
  displayName: 'Peking University Town',
  shortName: 'PKU Town',
  launchStatus: universityLaunchStatusById[PKU_UNIVERSITY_ID],
  firstNameInitial: 'P',
  lastNameInitial: 'K',
  themeColor: 'crimson',
  cultureProfile:
    'broadly scholarly, humanistic, intellectually open, research-strong, and debate-oriented',
  strengths: ['academic_prestige', 'broad_scholarship', 'student_formation', 'global_reputation'],
  weaknesses: ['discipline_coordination', 'operational_complexity', 'space_pressure'],
  initialMetrics: buildInitialCampusMetricsFromRankings(pkuRankingSources),
  npcArchetypes: governanceNpcArchetypes,
  activePresidentPersonaId: pkuUniversityNpcProfile.activePresidentPersonaId,
  presidentPersonaCandidates: pkuUniversityNpcProfile.presidentPersonaCandidates,
  aliases: ['pku-town', 'pku'],
  metricSeedMethod: rankingSnapshotMetricSeedMethod,
  rankingSources: pkuRankingSources,
} satisfies UniversityTownConfig;
