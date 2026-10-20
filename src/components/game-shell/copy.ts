import { findResident, type CampusNpcRole } from '../../../data/campusResidents';
import type { CampusMetricKey } from '../../../convex/campus/config';
import {
  governanceIssueCategories,
  type GovernanceIssueCategory,
  type GovernanceNpcRole,
} from '../../../data/governanceNpcs';

export type GameShellLanguage = 'en' | 'zh';

export type GovernanceNpcDisplayCopy = {
  label: string;
  bio: string;
  responsibility: string;
};

type GovernanceNpcDisplayContext = {
  name: string;
  townName: string;
};

export function normalizeGameShellLanguage(language?: string | null): GameShellLanguage {
  return language?.toLowerCase().startsWith('zh') ? 'zh' : 'en';
}

const defaultCopyContext = {
  President: { name: 'Avery Union', townName: 'T-Town' },
  'Policy & Council Coordinator': { name: 'Arden Upton', townName: 'T-Town' },
  'Discipline Strategy Officer': { name: 'Alma Underwood', townName: 'T-Town' },
  'Talent Cultivation Officer': { name: 'Ari Urban', townName: 'T-Town' },
  'Research & Academic Quality Officer': { name: 'Ada Usher', townName: 'T-Town' },
  'Student Development & Campus Life Officer': { name: 'Amara Ulrich', townName: 'T-Town' },
  'Faculty & Staff Representative': { name: 'Adrian Ueda', townName: 'T-Town' },
  'Finance & Operations Officer': { name: 'Athena Umber', townName: 'T-Town' },
  'External Cooperation Officer': { name: 'Amina Uribe', townName: 'T-Town' },
} satisfies Record<GovernanceNpcRole, GovernanceNpcDisplayContext>;

const roleCopy = {
  en: {
    President: {
      label: 'President',
      bio: '{{name}} enjoys hearing different perspectives on life in {{townName}}.',
      responsibility: 'Whole-campus strategy, tradeoffs, and final policy judgment.',
    },
    'Policy & Council Coordinator': {
      label: 'Policy & Council Coordinator',
      bio: '{{name}} enjoys thoughtful conversations about campus life and how people work together.',
      responsibility: 'Policy process, agenda setting, and administrative coordination.',
    },
    'Discipline Strategy Officer': {
      label: 'Discipline Strategy Officer',
      bio: '{{name}} watches how each proposal affects schools, departments, and the long-term academic structure of {{townName}}.',
      responsibility: 'Academic structure, discipline balance, and long-term strategic relevance.',
    },
    'Talent Cultivation Officer': {
      label: 'Talent Cultivation Officer',
      bio: '{{name}} focuses on student growth, mentorship, and learning paths that help students develop beyond scores.',
      responsibility: 'Student growth, mentorship, residential learning, and holistic education.',
    },
    'Research & Academic Quality Officer': {
      label: 'Research & Academic Quality Officer',
      bio: '{{name}} protects research quality and asks whether a proposal creates real academic value.',
      responsibility:
        'Research systems, academic standards, research platforms, and scholarly integrity.',
    },
    'Student Development & Campus Life Officer': {
      label: 'Student Development & Campus Life Officer',
      bio: '{{name}} looks at campus life from the student side, especially pressure, inclusion, and daily support.',
      responsibility: 'Student wellbeing, pressure, daily life, inclusion, and support systems.',
    },
    'Faculty & Staff Representative': {
      label: 'Faculty & Staff Representative',
      bio: '{{name}} speaks for the people who teach, mentor, and operate the campus every day.',
      responsibility: 'Teacher, mentor, administrative staff, and implementation workload reality.',
    },
    'Finance & Operations Officer': {
      label: 'Finance & Operations Officer',
      bio: '{{name}} checks cost, space, staffing, and whether a proposal can realistically be delivered.',
      responsibility: 'Budget, infrastructure, space, operations, and sustainability.',
    },
    'External Cooperation Officer': {
      label: 'External Cooperation Officer',
      bio: '{{name}} connects campus proposals with alumni, partners, reputation, and outside support.',
      responsibility:
        'International cooperation, alumni resources, reputation, partnerships, and external funding.',
    },
  },
  zh: {
    President: {
      label: '校长',
      bio: '{{name}} 喜欢倾听不同的观点，和同学聊聊 {{townName}} 的校园生活。',
      responsibility: '全校策略、政策取舍与最终决策。',
    },
    'Policy & Council Coordinator': {
      label: '政策与校务协调员',
      bio: '{{name}} 喜欢和同学交流校园生活，也对人与人如何合作很感兴趣。',
      responsibility: '政策流程、议程设置与行政协调。',
    },
    'Discipline Strategy Officer': {
      label: '学科战略官',
      bio: '{{name}} 关注提案如何影响院系结构、学科平衡和 {{townName}} 的长期发展方向。',
      responsibility: '学科结构、学科平衡与长期战略相关性。',
    },
    'Talent Cultivation Officer': {
      label: '人才培养官',
      bio: '{{name}} 关注学生成长、导师支持和学习路径，让学生不只追求成绩。',
      responsibility: '学生成长、导师制度、书院学习与全面教育。',
    },
    'Research & Academic Quality Officer': {
      label: '科研与学术质量官',
      bio: '{{name}} 负责守住科研质量，并判断提案是否真的创造学术价值。',
      responsibility: '科研体系、学术标准、研究平台与学术诚信。',
    },
    'Student Development & Campus Life Officer': {
      label: '学生发展与校园生活官',
      bio: '{{name}} 从学生日常体验出发，关注压力、包容性和校园支持。',
      responsibility: '学生身心状态、压力、日常生活、包容性与支持系统。',
    },
    'Faculty & Staff Representative': {
      label: '教职工代表',
      bio: '{{name}} 代表每天教学、指导和维持校园运转的人，提醒大家看见执行成本。',
      responsibility: '教师、导师、行政人员与真实执行负担。',
    },
    'Finance & Operations Officer': {
      label: '财务与运营官',
      bio: '{{name}} 负责检查预算、空间、人手和提案是否真的能够落地。',
      responsibility: '预算、基础设施、空间、运营与可持续性。',
    },
    'External Cooperation Officer': {
      label: '对外合作官',
      bio: '{{name}} 负责把校园提案连接到校友、合作伙伴、声誉和外部资源。',
      responsibility: '国际合作、校友资源、学校声誉、伙伴关系与外部资金。',
    },
  },
} satisfies Record<GameShellLanguage, Record<GovernanceNpcRole, GovernanceNpcDisplayCopy>>;

const issueCategoryLabels = {
  en: {
    student_life: 'Student Life',
    academic: 'Teaching & Academics',
    operations: 'Campus Operations',
    research: 'Research Development',
    external: 'External Cooperation',
    general: 'General Issue',
  },
  zh: {
    student_life: '学生生活',
    academic: '教学学术',
    operations: '校园运营',
    research: '科研发展',
    external: '外部合作',
    general: '综合议题',
  },
} satisfies Record<GameShellLanguage, Record<GovernanceIssueCategory, string>>;

const statusLabels = {
  en: {
    active: 'Collecting',
    council: 'Council',
    resolved: 'Resolved',
    draft: 'Draft',
    assembling: 'Assembling',
    deliberating: 'Deliberating',
    completed: 'Completed',
    failed: 'Failed',
  },
  zh: {
    active: '征集中',
    council: '校务会',
    resolved: '已决议',
    draft: '草稿',
    assembling: '召集中',
    deliberating: '讨论中',
    completed: '已完成',
    failed: '失败',
  },
} satisfies Record<GameShellLanguage, Record<string, string>>;

const councilAdoptionLabels = {
  en: {
    full: 'Full adoption',
    partial: 'Partial rollout',
    pilot: 'Pilot',
    delayed: 'Delayed',
    rejected: 'Rejected',
  },
  zh: {
    full: '正式推进',
    partial: '部分推进',
    pilot: '试点',
    delayed: '暂缓',
    rejected: '暂不采纳',
  },
} satisfies Record<GameShellLanguage, Record<string, string>>;

const councilStanceLabels = {
  en: {
    strong_support: 'Strongly supports',
    support: 'Supports',
    conditional_support: 'Supports with conditions',
    neutral: 'Neutral',
    oppose: 'Opposes',
    strong_oppose: 'Strongly opposes',
  },
  zh: {
    strong_support: '强烈支持',
    support: '支持',
    conditional_support: '有条件支持',
    neutral: '中立',
    oppose: '反对',
    strong_oppose: '强烈反对',
  },
} satisfies Record<GameShellLanguage, Record<string, string>>;

const metricLabels = {
  en: {
    academicPrestige: 'Academic Prestige',
    researchPerformance: 'Research Performance',
    teachingLearning: 'Teaching & Learning',
    graduateOutcomes: 'Graduate Outcomes',
    globalEngagement: 'Global Engagement',
    innovationSocialImpact: 'Innovation & Social Impact',
    institutionalCapacity: 'Institutional Capacity',
    studentExperience: 'Student Experience',
  },
  zh: {
    academicPrestige: '学术声誉',
    researchPerformance: '科研表现',
    teachingLearning: '教学质量',
    graduateOutcomes: '毕业发展',
    globalEngagement: '国际交流',
    innovationSocialImpact: '创新与社会影响',
    institutionalCapacity: '治理与执行力',
    studentExperience: '学生体验',
  },
} satisfies Record<GameShellLanguage, Record<CampusMetricKey, string>>;

export function getGovernanceNpcDisplayCopy(
  role: CampusNpcRole,
  language: GameShellLanguage,
  context?: Partial<GovernanceNpcDisplayContext>,
): GovernanceNpcDisplayCopy {
  const resident = findResident(role);
  if (resident) return { ...resident[language], responsibility: '' };
  const legacyRole = role as GovernanceNpcRole;
  const copy = roleCopy[language][legacyRole] ?? roleCopy.en[legacyRole];
  const resolvedContext = { ...defaultCopyContext[legacyRole], ...context };
  return {
    ...copy,
    bio: formatGovernanceNpcCopy(copy.bio, resolvedContext),
  };
}

function formatGovernanceNpcCopy(copy: string, context: GovernanceNpcDisplayContext) {
  return copy.replace(/\{\{name\}\}/g, context.name).replace(/\{\{townName\}\}/g, context.townName);
}

export function getIssueCategoryOptions(language: GameShellLanguage) {
  return governanceIssueCategories.map((id) => ({
    id,
    label: issueCategoryLabels[language][id] ?? issueCategoryLabels.en[id],
  }));
}

export function getIssueCategoryLabel(category: string, language: GameShellLanguage) {
  const labels = issueCategoryLabels[language] as Record<string, string>;
  return (
    labels[category] ?? issueCategoryLabels.en[category as GovernanceIssueCategory] ?? category
  );
}

export function getStatusLabel(status: string, language: GameShellLanguage) {
  const labels = statusLabels[language] as Record<string, string>;
  const englishLabels = statusLabels.en as Record<string, string>;
  return labels[status] ?? englishLabels[status] ?? status;
}

export function getCouncilAdoptionLabel(adoptionType: string, language: GameShellLanguage) {
  const labels = councilAdoptionLabels[language] as Record<string, string>;
  const englishLabels = councilAdoptionLabels.en as Record<string, string>;
  return labels[adoptionType] ?? englishLabels[adoptionType] ?? adoptionType;
}

export function getCouncilStanceLabel(stance: string, language: GameShellLanguage) {
  const labels = councilStanceLabels[language] as Record<string, string>;
  const englishLabels = councilStanceLabels.en as Record<string, string>;
  return labels[stance] ?? englishLabels[stance] ?? getStatusLabel(stance, language);
}

export function formatCouncilDate(dateKey: string, language: GameShellLanguage) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey);
  if (!match) return dateKey;
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  return new Intl.DateTimeFormat(language === 'zh' ? 'zh-CN' : 'en-US', {
    year: 'numeric',
    month: language === 'zh' ? 'long' : 'short',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(date);
}

export function getCouncilStatusLabel(status: string, language: GameShellLanguage) {
  const labels: Record<string, [string, string]> = {
    draft: ['尚未开始', 'Not started'],
    assembling: ['正在处理', 'Processing'],
    completed: ['已完成', 'Completed'],
    failed: ['运行失败', 'Failed'],
  };
  return labels[status]?.[language === 'zh' ? 0 : 1] ?? getStatusLabel(status, language);
}

export function getMetricLabel(metricKey: string, language: GameShellLanguage) {
  const labels = metricLabels[language] as Record<string, string>;
  return labels[metricKey] ?? metricLabels.en[metricKey as CampusMetricKey] ?? metricKey;
}

export function formatMetricDelta(delta: Record<string, number>, language: GameShellLanguage) {
  const changes = Object.entries(delta)
    .filter(([, value]) => value !== 0)
    .map(([key, value]) => {
      const label = getMetricLabel(key, language);
      return `${label} ${value > 0 ? '+' : ''}${value}`;
    });

  return changes.length > 0
    ? changes.join(', ')
    : language === 'zh'
      ? '指标无变化。'
      : 'No metric change.';
}
