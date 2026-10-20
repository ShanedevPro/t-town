import { THU_UNIVERSITY_ID } from '../../convex/campus/config';
import type { AcademicFieldId, CampusId } from '../../convex/campus/entry';

export type CampusDepartmentKind = 'school' | 'department' | 'college' | 'academy' | 'institute';
export type CampusDepartmentCategory = 'academic' | 'residential_college';

export type CampusDepartmentOption = {
  /** Stable local key. The MVP continues to persist only the display name. */
  id: string;
  kind: CampusDepartmentKind;
  category: CampusDepartmentCategory;
  /** Parent organization in the official Tsinghua tree. Omitted for top-level units. */
  parentId?: string;
  zhName: string;
  enName: string;
  /** Common abbreviations and historical/common names used only for matching. */
  aliases?: readonly string[];
  /** Applied only after the user explicitly selects this suggestion. */
  suggestedAcademicField?: AcademicFieldId;
};

export type CampusDepartmentLocale = 'zh' | 'en';

export type CampusDepartmentSource = {
  reviewedAt: string;
  zhUrl: string;
  enUrl: string;
  note: string;
};

export const campusDepartmentSources: Partial<Record<CampusId, CampusDepartmentSource>> = {
  [THU_UNIVERSITY_ID]: {
    reviewedAt: '2026-08-31',
    zhUrl: 'https://www.tsinghua.edu.cn/yxsz.htm',
    enUrl: 'https://www.tsinghua.edu.cn/en/Schools___Departments.htm',
    note: 'Includes official schools, departments, colleges, and named academic institutes. Excludes laboratories, teaching centers, and research centers that are not primary Campus Profile affiliations.',
  },
};

function option(
  id: string,
  kind: CampusDepartmentKind,
  zhName: string,
  enName: string,
  suggestedAcademicField?: AcademicFieldId,
  aliases?: readonly string[],
): Omit<CampusDepartmentOption, 'category' | 'parentId'> {
  return {
    id,
    kind,
    zhName,
    enName,
    ...(aliases?.length ? { aliases } : {}),
    ...(suggestedAcademicField ? { suggestedAcademicField } : {}),
  };
}

const tsinghuaDepartmentCatalog: readonly Omit<
  CampusDepartmentOption,
  'category' | 'parentId'
>[] = [
  // Architecture
  option(
    'thu-school-of-architecture',
    'school',
    '建筑学院',
    'School of Architecture',
    'engineering',
    ['建院'],
  ),
  option(
    'thu-school-of-architecture-department-of-architecture',
    'department',
    '建筑学院 · 建筑系',
    'School of Architecture · Department of Architecture',
    'engineering',
    ['建筑系'],
  ),
  option(
    'thu-school-of-architecture-department-of-urban-planning-and-design',
    'department',
    '建筑学院 · 城市规划系',
    'School of Architecture · Department of Urban Planning & Design',
    'engineering',
    ['城市规划系', '城规系'],
  ),
  option(
    'thu-school-of-architecture-department-of-building-science',
    'department',
    '建筑学院 · 建筑技术科学系',
    'School of Architecture · Department of Building Science',
    'engineering',
    ['建筑技术科学系', '建科系'],
  ),
  option(
    'thu-school-of-architecture-department-of-landscape-architecture',
    'department',
    '建筑学院 · 景观学系',
    'School of Architecture · Department of Landscape Architecture',
    'engineering',
    ['景观学系', '景观系'],
  ),

  // Civil engineering and environment
  option(
    'thu-school-of-civil-engineering',
    'school',
    '土木水利学院',
    'School of Civil Engineering',
    'engineering',
    ['土水学院', '土水'],
  ),
  option(
    'thu-school-of-civil-engineering-department-of-civil-engineering',
    'department',
    '土木水利学院 · 土木工程系',
    'School of Civil Engineering · Department of Civil Engineering',
    'engineering',
    ['土木工程系', '土木系'],
  ),
  option(
    'thu-school-of-civil-engineering-department-of-hydraulic-engineering',
    'department',
    '土木水利学院 · 水利水电工程系',
    'School of Civil Engineering · Department of Hydraulic Engineering',
    'engineering',
    ['水利水电工程系', '水利系'],
  ),
  option(
    'thu-school-of-civil-engineering-department-of-construction-management',
    'department',
    '土木水利学院 · 建设管理系',
    'School of Civil Engineering · Department of Construction Management',
    undefined,
    ['建设管理系', '建管系'],
  ),
  option(
    'thu-school-of-civil-engineering-department-of-ocean-engineering',
    'department',
    '土木水利学院 · 海洋工程系',
    'School of Civil Engineering · Department of Ocean Engineering',
    'engineering',
    ['海洋工程系'],
  ),
  option(
    'thu-school-of-civil-engineering-department-of-transportation-engineering',
    'department',
    '土木水利学院 · 交通工程系',
    'School of Civil Engineering · Department of Transportation Engineering',
    'engineering',
    ['交通工程系'],
  ),
  option(
    'thu-school-of-environment',
    'school',
    '环境学院',
    'School of Environment',
    'engineering',
    ['环境系'],
  ),
  option(
    'thu-school-of-environment-department-of-environmental-engineering',
    'department',
    '环境学院 · 环境工程系',
    'School of Environment · Department of Environmental Engineering',
    'engineering',
    ['环境工程系'],
  ),
  option(
    'thu-school-of-environment-department-of-environmental-science-and-health',
    'department',
    '环境学院 · 环境科学与健康系',
    'School of Environment · Department of Environmental Science and Health',
    undefined,
    ['环境科学与健康系'],
  ),
  option(
    'thu-school-of-environment-department-of-environmental-sustainable-system-management',
    'department',
    '环境学院 · 环境可持续系统管理系',
    'School of Environment · Department of Environmental Sustainable System Management',
    undefined,
    ['环境可持续系统管理系'],
  ),

  // Mechanical engineering and aerospace
  option(
    'thu-school-of-mechanical-engineering',
    'school',
    '机械工程学院',
    'School of Mechanical Engineering',
    'engineering',
    ['机械学院', 'SME'],
  ),
  option(
    'thu-school-of-mechanical-engineering-department-of-mechanical-engineering',
    'department',
    '机械工程学院 · 机械工程系',
    'School of Mechanical Engineering · Department of Mechanical Engineering',
    'engineering',
    ['机械工程系', '机械系'],
  ),
  option(
    'thu-school-of-mechanical-engineering-department-of-precision-instrument',
    'department',
    '机械工程学院 · 精密仪器系',
    'School of Mechanical Engineering · Department of Precision Instrument',
    'engineering',
    ['精密仪器系', '精仪系', 'DPI'],
  ),
  option(
    'thu-school-of-mechanical-engineering-department-of-energy-and-power-engineering',
    'department',
    '机械工程学院 · 能源与动力工程系',
    'School of Mechanical Engineering · Department of Energy and Power Engineering',
    'engineering',
    ['能源与动力工程系', '能动系', 'DEPE'],
  ),
  option(
    'thu-school-of-mechanical-engineering-school-of-vehicle-and-mobility',
    'school',
    '机械工程学院 · 车辆与运载学院',
    'School of Mechanical Engineering · School of Vehicle and Mobility',
    'engineering',
    ['车辆与运载学院', '车辆学院', 'SVM'],
  ),
  option(
    'thu-school-of-mechanical-engineering-department-of-industrial-engineering',
    'department',
    '机械工程学院 · 工业工程系',
    'School of Mechanical Engineering · Department of Industrial Engineering',
    'engineering',
    ['工业工程系', 'IE'],
  ),
  option(
    'thu-school-of-aerospace-engineering',
    'school',
    '航天航空学院',
    'School of Aerospace Engineering',
    'engineering',
    ['航院'],
  ),
  option(
    'thu-school-of-aerospace-engineering-department-of-engineering-mechanics',
    'department',
    '航天航空学院 · 工程力学系',
    'School of Aerospace Engineering · Department of Engineering Mechanics',
    'engineering',
    ['工程力学系', '力学系'],
  ),
  option(
    'thu-school-of-aerospace-engineering-department-of-aeronautical-and-astronautical-engineering',
    'department',
    '航天航空学院 · 航空宇航工程系',
    'School of Aerospace Engineering · Department of Aeronautical & Astronautical Engineering',
    'engineering',
    ['航空宇航工程系', '航空宇航系'],
  ),

  // Information science and engineering
  option(
    'thu-school-of-information-science-and-technology',
    'school',
    '信息科学技术学院',
    'School of Information Science and Technology',
    'engineering',
    ['信息学院', 'SIST'],
  ),
  option(
    'thu-school-of-information-science-and-technology-department-of-electronic-engineering',
    'department',
    '信息科学技术学院 · 电子工程系',
    'School of Information Science and Technology · Department of Electronic Engineering',
    'engineering',
    ['电子工程系', '电子系', 'EE'],
  ),
  option(
    'thu-school-of-information-science-and-technology-department-of-computer-science-and-technology',
    'department',
    '信息科学技术学院 · 计算机科学与技术系',
    'School of Information Science and Technology · Department of Computer Science and Technology',
    'engineering',
    ['计算机科学与技术系', '计算机系', '计科', 'CS', 'CST'],
  ),
  option(
    'thu-school-of-information-science-and-technology-department-of-automation',
    'department',
    '信息科学技术学院 · 自动化系',
    'School of Information Science and Technology · Department of Automation',
    'engineering',
    ['自动化系', '自动化', 'AU'],
  ),
  option(
    'thu-school-of-information-science-and-technology-school-of-integrated-circuits',
    'school',
    '信息科学技术学院 · 集成电路学院',
    'School of Information Science and Technology · School of Integrated Circuits',
    'engineering',
    ['集成电路学院', '集成电路', 'IC'],
  ),
  option(
    'thu-school-of-information-science-and-technology-institute-for-network-sciences-and-cyberspace',
    'institute',
    '信息科学技术学院 · 网络科学与网络空间研究院',
    'School of Information Science and Technology · Institute for Network Sciences and Cyberspace',
    'engineering',
    ['网络科学与网络空间研究院', '网络研究院', 'INSC'],
  ),
  option(
    'thu-school-of-information-science-and-technology-school-of-software',
    'school',
    '信息科学技术学院 · 软件学院',
    'School of Information Science and Technology · School of Software',
    'engineering',
    ['软件学院', '软院', 'THSS'],
  ),
  option('thu-college-of-ai', 'college', '人工智能学院', 'College of AI', 'engineering', [
    'AI学院',
    'AI',
  ]),
  option(
    'thu-school-of-materials-science-and-engineering',
    'school',
    '材料学院',
    'School of Materials Science and Engineering',
    undefined,
    ['材料系', 'MSE'],
  ),
  option(
    'thu-department-of-electrical-engineering',
    'department',
    '电机工程与应用电子技术系',
    'Department of Electrical Engineering',
    'engineering',
    ['电机系', 'EEA'],
  ),
  option(
    'thu-department-of-engineering-physics',
    'department',
    '工程物理系',
    'Department of Engineering Physics',
    'engineering',
    ['工物系', 'EP'],
  ),
  option(
    'thu-department-of-chemical-engineering',
    'department',
    '化学工程系',
    'Department of Chemical Engineering',
    'engineering',
    ['化工系'],
  ),
  option(
    'thu-institute-of-nuclear-and-new-energy-technology',
    'institute',
    '核能与新能源技术研究院',
    'Institute of Nuclear and New Energy Technology',
    'engineering',
    ['核研院', 'INET'],
  ),
  option(
    'thu-school-of-safety-science',
    'school',
    '安全科学学院',
    'School of Safety Science',
    'engineering',
    ['安全学院'],
  ),

  // Sciences
  option('thu-school-of-sciences', 'school', '理学院', 'School of Sciences', 'science'),
  option(
    'thu-school-of-sciences-department-of-mathematical-sciences',
    'department',
    '理学院 · 数学科学系',
    'School of Sciences · Department of Mathematical Sciences',
    'science',
    ['数学科学系', '数学系'],
  ),
  option(
    'thu-school-of-sciences-department-of-physics',
    'department',
    '理学院 · 物理系',
    'School of Sciences · Department of Physics',
    'science',
    ['物理系'],
  ),
  option(
    'thu-school-of-sciences-department-of-chemistry',
    'department',
    '理学院 · 化学系',
    'School of Sciences · Department of Chemistry',
    'science',
    ['化学系'],
  ),
  option(
    'thu-school-of-sciences-department-of-earth-system-science',
    'department',
    '理学院 · 地球系统科学系',
    'School of Sciences · Department of Earth System Science',
    'science',
    ['地球系统科学系', '地学系'],
  ),
  option(
    'thu-school-of-sciences-department-of-astronomy',
    'department',
    '理学院 · 天文系',
    'School of Sciences · Department of Astronomy',
    'science',
    ['天文系'],
  ),
  option(
    'thu-department-of-psychological-and-cognitive-sciences',
    'department',
    '心理与认知科学系',
    'Department of Psychological and Cognitive Sciences',
    'education',
    ['心理系', 'PCS'],
  ),
  option(
    'thu-department-of-statistics-and-data-science',
    'department',
    '统计与数据科学系',
    'Department of Statistics and Data Science',
    'science',
    ['统计系', 'STAT'],
  ),
  option(
    'thu-school-of-life-sciences',
    'school',
    '生命科学学院',
    'School of Life Sciences',
    'science',
    ['生命学院', '生科院'],
  ),

  // Medicine and health
  option('thu-medicine', 'school', '医学院（TM）', 'Tsinghua Medicine', 'medicine', [
    '医学院',
    'TM',
  ]),
  option(
    'thu-medicine-school-of-basic-medical-sciences',
    'school',
    '医学院 · 基础医学院',
    'Tsinghua Medicine · School of Basic Medical Sciences',
    'medicine',
    ['基础医学院'],
  ),
  option(
    'thu-medicine-school-of-pharmaceutical-sciences',
    'school',
    '医学院 · 药学院',
    'Tsinghua Medicine · School of Pharmaceutical Sciences',
    'medicine',
    ['药学院', 'SPS'],
  ),
  option(
    'thu-medicine-school-of-clinical-medicine',
    'school',
    '医学院 · 临床医学院（北京清华长庚医院）',
    'Tsinghua Medicine · School of Clinical Medicine (Beijing Tsinghua Changgung Hospital)',
    'medicine',
    ['临床医学院', '清华长庚医院'],
  ),
  option(
    'thu-medicine-school-of-biomedical-engineering',
    'school',
    '医学院 · 生物医学工程学院',
    'Tsinghua Medicine · School of Biomedical Engineering',
    'engineering',
    ['生物医学工程学院', 'BME'],
  ),
  option(
    'thu-medicine-school-of-healthcare-management',
    'school',
    '医学院 · 医疗管理学院',
    'Tsinghua Medicine · School of Healthcare Management',
    'management',
    ['医疗管理学院'],
  ),
  option(
    'thu-vanke-school-of-public-health',
    'school',
    '万科公共卫生与健康学院',
    'Vanke School of Public Health (SPH)',
    'medicine',
    ['公卫学院', 'VSPH', 'SPH'],
  ),

  // Named academic institutes on the official Schools & Departments page.
  option(
    'thu-institute-for-advanced-study',
    'institute',
    '高等研究院',
    'Institute for Advanced Study',
    undefined,
    ['高研院', 'IAS'],
  ),
  option(
    'thu-institute-for-interdisciplinary-information-sciences',
    'institute',
    '交叉信息研究院',
    'Institute for Interdisciplinary Information Sciences',
    undefined,
    ['叉院', 'IIIS'],
  ),
  option(
    'thu-institute-for-aero-engine',
    'institute',
    '航空发动机研究院',
    'Institute for Aero Engine',
    'engineering',
    ['航发院'],
  ),
  option(
    'thu-institute-of-multidisciplinary-biomedical-research',
    'institute',
    '生物医学交叉研究院',
    'Tsinghua Institute of Multidisciplinary Biomedical Research',
    undefined,
    ['TIMBR'],
  ),
  option(
    'thu-institute-for-ai-industry-research',
    'institute',
    '智能产业研究院',
    'Institute for AI Industry Research',
    undefined,
    ['AIR'],
  ),
  option(
    'thu-institute-for-carbon-neutrality',
    'institute',
    '碳中和研究院',
    'Institute for Carbon Neutrality',
  ),
  option(
    'thu-institute-for-international-and-area-studies',
    'institute',
    '国际与地区研究院',
    'Institute for International and Area Studies',
    undefined,
    ['IIAS'],
  ),

  // Economics, management, humanities, and social sciences
  option(
    'thu-school-of-economics-and-management',
    'school',
    '经济管理学院',
    'School of Economics and Management',
    undefined,
    ['经管学院', '经管', 'SEM'],
  ),
  option(
    'thu-school-of-economics-and-management-department-of-accounting',
    'department',
    '经济管理学院 · 会计系',
    'School of Economics and Management · Department of Accounting',
    'management',
    ['会计系'],
  ),
  option(
    'thu-school-of-economics-and-management-department-of-economics',
    'department',
    '经济管理学院 · 经济系',
    'School of Economics and Management · Department of Economics',
    'economics',
    ['经济系'],
  ),
  option(
    'thu-school-of-economics-and-management-department-of-finance',
    'department',
    '经济管理学院 · 金融系',
    'School of Economics and Management · Department of Finance',
    'economics',
    ['金融系'],
  ),
  option(
    'thu-school-of-economics-and-management-department-of-innovation-entrepreneurship-and-strategy',
    'department',
    '经济管理学院 · 创新创业与战略系',
    'School of Economics and Management · Department of Innovation, Entrepreneurship and Strategy',
    'management',
    ['创新创业与战略系'],
  ),
  option(
    'thu-school-of-economics-and-management-department-of-leadership-and-organization-management',
    'department',
    '经济管理学院 · 领导力与组织管理系',
    'School of Economics and Management · Department of Leadership and Organization Management',
    'management',
    ['领导力与组织管理系'],
  ),
  option(
    'thu-school-of-economics-and-management-department-of-management-science-and-engineering',
    'department',
    '经济管理学院 · 管理科学与工程系',
    'School of Economics and Management · Department of Management Science and Engineering',
    'management',
    ['管理科学与工程系'],
  ),
  option(
    'thu-school-of-economics-and-management-department-of-marketing',
    'department',
    '经济管理学院 · 市场营销系',
    'School of Economics and Management · Department of Marketing',
    'management',
    ['市场营销系'],
  ),
  option(
    'thu-school-of-public-policy-and-management',
    'school',
    '公共管理学院',
    'School of Public Policy & Management',
    'management',
    ['公管学院', 'SPPM'],
  ),
  option('thu-school-of-marxism', 'school', '马克思主义学院', 'School of Marxism', 'law', ['马院']),
  option('thu-school-of-humanities', 'school', '人文学院', 'School of Humanities', undefined, [
    '人文',
  ]),
  option(
    'thu-school-of-humanities-department-of-chinese-language-and-literature',
    'department',
    '人文学院 · 中国语言文学系',
    'School of Humanities · Department of Chinese Language and Literature',
    'literature',
    ['中国语言文学系', '中文系'],
  ),
  option(
    'thu-school-of-humanities-department-of-history',
    'department',
    '人文学院 · 历史系',
    'School of Humanities · Department of History',
    'history',
    ['历史系'],
  ),
  option(
    'thu-school-of-humanities-department-of-the-history-of-science',
    'department',
    '人文学院 · 科学史系',
    'School of Humanities · Department of the History of Science',
    undefined,
    ['科学史系'],
  ),
  option(
    'thu-school-of-humanities-department-of-philosophy',
    'department',
    '人文学院 · 哲学系',
    'School of Humanities · Department of Philosophy',
    'philosophy',
    ['哲学系'],
  ),
  option(
    'thu-department-of-foreign-languages-and-literatures',
    'department',
    '外国语言文学系',
    'Department of Foreign Languages and Literatures',
    'literature',
    ['外文系', '外语系', 'DFLL'],
  ),
  option(
    'thu-school-of-social-sciences',
    'school',
    '社会科学学院',
    'School of Social Sciences',
    undefined,
    ['社科学院', '社科院'],
  ),
  option(
    'thu-school-of-social-sciences-department-of-sociology',
    'department',
    '社会科学学院 · 社会学系',
    'School of Social Sciences · Department of Sociology',
    'law',
    ['社会学系'],
  ),
  option(
    'thu-school-of-social-sciences-department-of-political-science',
    'department',
    '社会科学学院 · 政治学系',
    'School of Social Sciences · Department of Political Science',
    'law',
    ['政治学系'],
  ),
  option(
    'thu-school-of-social-sciences-department-of-international-relations',
    'department',
    '社会科学学院 · 国际关系学系',
    'School of Social Sciences · Department of International Relations',
    'law',
    ['国际关系学系', '国际关系系', '国关系'],
  ),
  option(
    'thu-school-of-social-sciences-institute-of-economics',
    'institute',
    '社会科学学院 · 经济学研究所',
    'School of Social Sciences · Institute of Economics',
    'economics',
    ['经济学研究所'],
  ),
  option('thu-school-of-law', 'school', '法学院', 'School of Law', 'law', ['法学', 'Law']),
  option(
    'thu-school-of-journalism-and-communication',
    'school',
    '新闻与传播学院',
    'School of Journalism and Communication',
    'literature',
    ['新闻学院', '新闻传播学院', 'TSJC'],
  ),
  option(
    'thu-pbc-school-of-finance',
    'school',
    '五道口金融学院',
    'PBC School of Finance',
    'economics',
    ['五道口', 'PBCSF'],
  ),

  // Arts and design
  option(
    'thu-academy-of-arts-and-design',
    'academy',
    '美术学院',
    'Academy of Arts & Design',
    'arts',
    ['美院', 'AAD'],
  ),
  option(
    'thu-academy-of-arts-and-design-department-of-art-history',
    'department',
    '美术学院 · 艺术史论系',
    'Academy of Arts & Design · Department of Art History',
    'arts',
    ['艺术史论系'],
  ),
  option(
    'thu-academy-of-arts-and-design-department-of-industrial-design',
    'department',
    '美术学院 · 工业设计系',
    'Academy of Arts & Design · Department of Industrial Design',
    'arts',
    ['工业设计系'],
  ),
  option(
    'thu-academy-of-arts-and-design-department-of-environmental-art-design',
    'department',
    '美术学院 · 环境艺术设计系',
    'Academy of Arts & Design · Department of Environmental Art Design',
    'arts',
    ['环境艺术设计系', '环艺系'],
  ),
  option(
    'thu-academy-of-arts-and-design-department-of-ceramic-design',
    'department',
    '美术学院 · 陶瓷艺术设计系',
    'Academy of Arts & Design · Department of Ceramic Design',
    'arts',
    ['陶瓷艺术设计系'],
  ),
  option(
    'thu-academy-of-arts-and-design-department-of-visual-communication-design',
    'department',
    '美术学院 · 视觉传达设计系',
    'Academy of Arts & Design · Department of Visual Communication Design',
    'arts',
    ['视觉传达设计系', '视传系'],
  ),
  option(
    'thu-academy-of-arts-and-design-department-of-textile-and-fashion-design',
    'department',
    '美术学院 · 染织服装艺术设计系',
    'Academy of Arts & Design · Department of Textile and Fashion Design',
    'arts',
    ['染织服装艺术设计系', '染服系'],
  ),
  option(
    'thu-academy-of-arts-and-design-department-of-information-art-and-design',
    'department',
    '美术学院 · 信息艺术设计系',
    'Academy of Arts & Design · Department of Information Art & Design',
    'arts',
    ['信息艺术设计系', '信艺系'],
  ),
  option(
    'thu-academy-of-arts-and-design-department-of-art-and-crafts',
    'department',
    '美术学院 · 工艺美术系',
    'Academy of Arts & Design · Department of Art and Crafts',
    'arts',
    ['工艺美术系'],
  ),
  option(
    'thu-academy-of-arts-and-design-department-of-painting',
    'department',
    '美术学院 · 绘画系',
    'Academy of Arts & Design · Department of Painting',
    'arts',
    ['绘画系'],
  ),
  option(
    'thu-academy-of-arts-and-design-department-of-sculpture',
    'department',
    '美术学院 · 雕塑系',
    'Academy of Arts & Design · Department of Sculpture',
    'arts',
    ['雕塑系'],
  ),
  option('thu-school-of-education', 'school', '教育学院', 'School of Education', 'education'),

  // Graduate schools and residential colleges
  option(
    'thu-shenzhen-international-graduate-school',
    'school',
    '深圳国际研究生院',
    'Shenzhen International Graduate School',
    undefined,
    ['SIGS'],
  ),
  option('thu-schwarzman-college', 'college', '苏世民书院', 'Schwarzman College', undefined, [
    'Schwarzman Scholars',
  ]),
  option('thu-xinya-college', 'college', '新雅书院', 'Xinya College'),
  option('thu-zhili-college', 'college', '致理书院', 'Zhili College'),
  option('thu-rixin-college', 'college', '日新书院', 'Rixin College'),
  option('thu-weiyang-college', 'college', '未央书院', 'Weiyang College'),
  option('thu-tanwei-college', 'college', '探微书院', 'Tanwei College'),
  option('thu-xingjian-college', 'college', '行健书院', 'Xingjian College'),
  option('thu-qiuzhen-college', 'college', '求真书院', 'Qiuzhen College'),
  option('thu-weixian-college', 'college', '为先书院', 'Weixian College'),
  option('thu-xiuzhong-college', 'college', '秀钟书院', 'Xiuzhong College'),
  option('thu-dushi-college', 'college', '笃实书院', 'Dushi College'),
  option('thu-zhishan-college', 'college', '至善书院', 'Zhishan College'),
  option('thu-wuqiong-college', 'college', '无穹书院', 'Wuqiong College'),
  option('thu-zijing-college', 'college', '紫荆书院', 'Zijing College'),
  option('thu-ziqiang-college', 'college', '自强书院', 'Ziqiang College'),
  option('thu-shuimu-college', 'college', '水木书院', 'Shuimu College'),
  option(
    'thu-global-innovation-exchange-institute',
    'institute',
    '全球创新学院',
    'Global Innovation Exchange Institute',
    undefined,
    ['GIX'],
  ),
  option(
    'thu-national-graduate-college-for-engineers',
    'college',
    '国家卓越工程师学院',
    'National Graduate College for Engineers',
    'engineering',
    ['卓越工程师学院', 'NGCE'],
  ),
  option(
    'thu-department-of-physical-education',
    'department',
    '体育部',
    'Department of Physical Education',
    'education',
  ),
];

const tsinghuaResidentialCollegeIds = new Set([
  'thu-xinya-college',
  'thu-zhili-college',
  'thu-rixin-college',
  'thu-weiyang-college',
  'thu-tanwei-college',
  'thu-xingjian-college',
  'thu-qiuzhen-college',
  'thu-weixian-college',
  'thu-xiuzhong-college',
  'thu-dushi-college',
  'thu-zhishan-college',
  'thu-wuqiong-college',
  'thu-zijing-college',
  'thu-ziqiang-college',
  'thu-shuimu-college',
]);

function buildCampusDepartmentHierarchy(
  catalog: readonly Omit<CampusDepartmentOption, 'category' | 'parentId'>[],
): readonly CampusDepartmentOption[] {
  const byChineseName = new Map(catalog.map((department) => [department.zhName, department]));

  return catalog.map((department) => {
    const parentName = department.zhName.split(' · ', 2)[0];
    const parent = parentName === department.zhName ? undefined : byChineseName.get(parentName);

    return {
      ...department,
      category: tsinghuaResidentialCollegeIds.has(department.id)
        ? 'residential_college'
        : 'academic',
      ...(parent ? { parentId: parent.id } : {}),
    };
  });
}

const tsinghuaDepartments = buildCampusDepartmentHierarchy(tsinghuaDepartmentCatalog);

export const campusDepartments: Partial<Record<CampusId, readonly CampusDepartmentOption[]>> = {
  [THU_UNIVERSITY_ID]: tsinghuaDepartments,
};

export function getCampusDepartmentOptions(
  campusId: string | null | undefined,
): readonly CampusDepartmentOption[] {
  if (campusId === THU_UNIVERSITY_ID) {
    return campusDepartments[THU_UNIVERSITY_ID] ?? [];
  }
  return [];
}

export function getCampusDepartmentDisplayName(
  department: CampusDepartmentOption,
  locale: CampusDepartmentLocale,
) {
  return locale === 'zh' ? department.zhName : department.enName;
}

export function getCampusDepartmentShortDisplayName(
  department: CampusDepartmentOption,
  locale: CampusDepartmentLocale,
) {
  return getCampusDepartmentDisplayName(department, locale).split(' · ').at(-1) ?? '';
}

export function getCampusAcademicDepartmentOptions(
  options: readonly CampusDepartmentOption[],
): readonly CampusDepartmentOption[] {
  return options.filter((department) => department.category === 'academic');
}

export function getCampusResidentialCollegeOptions(
  options: readonly CampusDepartmentOption[],
): readonly CampusDepartmentOption[] {
  return options.filter((department) => department.category === 'residential_college');
}

export function getCampusDepartmentRootOptions(
  options: readonly CampusDepartmentOption[],
): readonly CampusDepartmentOption[] {
  return options.filter(
    (department) => department.category === 'academic' && department.parentId === undefined,
  );
}

export function getCampusDepartmentChildOptions(
  options: readonly CampusDepartmentOption[],
  parentId: string | null | undefined,
): readonly CampusDepartmentOption[] {
  if (!parentId) return [];
  return options.filter((department) => department.parentId === parentId);
}

export function getCampusDepartmentRootOption(
  options: readonly CampusDepartmentOption[],
  department: CampusDepartmentOption,
) {
  if (!department.parentId) return department;
  return options.find((candidate) => candidate.id === department.parentId) ?? department;
}

export function normalizeCampusDepartmentSearchValue(value: string) {
  return value
    .normalize('NFKC')
    .toLocaleLowerCase('en-US')
    .replace(/[·•/／,_()（）&-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function findCampusDepartmentOptionByDisplayName(
  options: readonly CampusDepartmentOption[],
  value: string,
) {
  const normalizedValue = normalizeCampusDepartmentSearchValue(value);
  if (!normalizedValue) return undefined;

  return options.find(
    (department) =>
      normalizeCampusDepartmentSearchValue(department.zhName) === normalizedValue ||
      normalizeCampusDepartmentSearchValue(department.enName) === normalizedValue,
  );
}

export function filterCampusDepartmentOptions(
  options: readonly CampusDepartmentOption[],
  query: string,
  limit = options.length,
) {
  const normalizedLimit = Math.max(0, Math.floor(limit));
  if (normalizedLimit === 0) return [];

  const normalizedQuery = normalizeCampusDepartmentSearchValue(query);
  if (!normalizedQuery) return options.slice(0, normalizedLimit);

  const searchableValues = (department: CampusDepartmentOption) =>
    [department.zhName, department.enName, ...(department.aliases ?? [])].map(
      normalizeCampusDepartmentSearchValue,
    );
  const exactMatches = options.filter((department) =>
    searchableValues(department).some((value) => value === normalizedQuery),
  );

  // A short alias such as "CS" should not be buried beneath incidental matches
  // such as the "cs" in "sciences".
  if (exactMatches.length > 0) return exactMatches.slice(0, normalizedLimit);

  return options
    .filter((department) =>
      searchableValues(department).some((value) => value.includes(normalizedQuery)),
    )
    .slice(0, normalizedLimit);
}
