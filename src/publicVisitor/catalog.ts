import type { CampusCatalogId, PublicVisitorCatalog, PublicVisitorNpc } from './types';

const roleDefinitions = [
  {
    id: 'president',
    role: '校长 / President',
    characterKey: 'npc-president',
    bio: '喜欢倾听不同观点，与同学聊聊校园生活。',
  },
  {
    id: 'policy-coordinator',
    role: '政策与校务协调员',
    characterKey: 'npc-coordinator',
    bio: '喜欢有条理的交流，关心校园生活与人与人之间的合作。',
  },
  {
    id: 'discipline-strategy',
    role: '学科战略官',
    characterKey: 'npc-discipline',
    bio: '关注学科结构、跨学科协作与大学长期的学术生态。',
  },
  {
    id: 'talent-development',
    role: '人才培养官',
    characterKey: 'npc-talent',
    bio: '关注通识教育、导师支持与学生的长期成长路径。',
  },
  {
    id: 'research-quality',
    role: '科研与学术质量官',
    characterKey: 'npc-research',
    bio: '关注科研价值、学术标准、研究平台与学术诚信。',
  },
  {
    id: 'student-life',
    role: '学生发展与校园生活官',
    characterKey: 'npc-campus-life',
    bio: '关注学生压力、日常体验、包容性与校园支持系统。',
  },
  {
    id: 'faculty-staff',
    role: '教职员工代表',
    characterKey: 'npc-faculty',
    bio: '从教师、导师与行政人员视角评估执行负担和支持条件。',
  },
  {
    id: 'finance-operations',
    role: '财务与运营官',
    characterKey: 'npc-finance',
    bio: '关注预算、空间、基础设施、运营负担与试点可行性。',
  },
  {
    id: 'external-cooperation',
    role: '外部合作官',
    characterKey: 'npc-external',
    bio: '关注校友、国际合作、社会伙伴与大学的公共影响。',
  },
] as const;

const campusNpcData: Record<
  CampusCatalogId,
  {
    names: readonly string[];
    positions: readonly Readonly<{ x: number; y: number }>[];
  }
> = {
  thu_town: {
    names: [
      'Tessa Hua',
      'Theo Han',
      'Tian He',
      'Tara Hong',
      'Tao Huang',
      'Tina Hui',
      'Tristan Hu',
      'Teresa Huo',
      'Tony He',
    ],
    positions: [
      { x: 20, y: 20 },
      { x: 36, y: 3 },
      { x: 14, y: 3 },
      { x: 26, y: 35 },
      { x: 36, y: 19 },
      { x: 10, y: 32 },
      { x: 26, y: 10 },
      { x: 7, y: 21 },
      { x: 13, y: 13 },
    ],
  },
  pku_town: {
    names: [
      'Paula Ke',
      'Perry Kong',
      'Phoebe Kang',
      'Peter Kuang',
      'Priya Kao',
      'Pearl Kuo',
      'Parker Kun',
      'Penny Kang',
      'Philip Ke',
    ],
    positions: [
      { x: 20, y: 19 },
      { x: 3, y: 36 },
      { x: 36, y: 34 },
      { x: 34, y: 7 },
      { x: 3, y: 19 },
      { x: 20, y: 36 },
      { x: 20, y: 3 },
      { x: 32, y: 22 },
      { x: 11, y: 27 },
    ],
  },
};

function buildNpcs(campusId: CampusCatalogId): readonly PublicVisitorNpc[] {
  const campus = campusNpcData[campusId];
  return roleDefinitions.map((definition, index) => ({
    id: `${campusId}-${definition.id}`,
    name: campus.names[index],
    role: definition.role,
    characterKey: definition.characterKey,
    bio: definition.bio,
    position: campus.positions[index],
  }));
}

const governanceFlow = [
  {
    id: 'listen',
    title: '1. 倾听与整理',
    description: '学生与 NPC 交流，把校园观察整理成结构化议题。',
  },
  {
    id: 'deliberate',
    title: '2. 公开讨论',
    description: '校园成员从不同治理视角补充事实、影响与权衡。',
  },
  {
    id: 'vote',
    title: '3. 校园投票',
    description: '获批成员可以表达支持、反对或保留意见。',
  },
  {
    id: 'council',
    title: '4. 校务会决策',
    description: '校务 NPC 结合投票与专业意见形成结果和理由。',
  },
] as const;

const sharedMetrics = [
  { id: 'academic', label: '学术与研究', summary: '展示学术生态与研究发展方向。' },
  { id: 'learning', label: '教学与成长', summary: '展示教学体验与人才培养方向。' },
  { id: 'experience', label: '校园体验', summary: '展示校园生活、支持与包容性方向。' },
  { id: 'capacity', label: '治理与执行', summary: '展示资源、运营与制度执行方向。' },
] as const;

export const publicVisitorCatalogs: Readonly<Record<CampusCatalogId, PublicVisitorCatalog>> = {
  thu_town: {
    campusId: 'thu_town',
    displayName: 'Tsinghua University Town',
    shortName: 'THU-Town',
    themeColor: '#6f4aa8',
    dataNotice:
      '公开预览连接持续运行的小镇，仅展示地图与 NPC 状态；不显示真人、账号或用户生成内容。',
    npcs: buildNpcs('thu_town'),
    governanceFlow,
    example: {
      isExample: true,
      issueId: 'thu-example-study-space',
      issueTitle: '【示例议题】延长共享学习空间开放时段',
      issueSummary: '建议选择一处学习空间开展夜间延时开放试点，并同步配置安全与值班支持。',
      councilResult: '【示例校务会结果】通过四周小范围试点',
      councilReason: '先验证真实需求与运营负担，再根据使用情况决定是否扩大。',
      disclaimer: '以上议题、投票与结果均为虚构示例，不代表真实用户或学校决定。',
    },
    metrics: sharedMetrics,
  },
  pku_town: {
    campusId: 'pku_town',
    displayName: 'Peking University Town',
    shortName: 'PKU-Town',
    themeColor: '#9f2337',
    dataNotice:
      '公开预览连接持续运行的小镇，仅展示地图与 NPC 状态；不显示真人、账号或用户生成内容。',
    npcs: buildNpcs('pku_town'),
    governanceFlow,
    example: {
      isExample: true,
      issueId: 'pku-example-cross-discipline',
      issueTitle: '【示例议题】设立跨学科学生提案日',
      issueSummary: '建议每学期开放一次跨学科提案活动，让不同专业学生共同提出校园改进方案。',
      councilResult: '【示例校务会结果】批准一次校园级试办',
      councilReason: '以一次活动检验参与度、组织成本和跨院系协作效果。',
      disclaimer: '以上议题、投票与结果均为虚构示例，不代表真实用户或学校决定。',
    },
    metrics: sharedMetrics,
  },
};

export function getPublicVisitorCatalog(campusId: CampusCatalogId): PublicVisitorCatalog {
  return publicVisitorCatalogs[campusId];
}
