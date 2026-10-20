// School identity catalogue for registration. Listing a school does not open its
// game world or override the existing email and server admission rules.
export const registrationUniversities = [
  {
    id: 'thu_town',
    zh: '清华大学',
    en: 'Tsinghua University',
    aliases: ['清华', 'THU', 'tsinghua'],
  },
  { id: 'pku_town', zh: '北京大学', en: 'Peking University', aliases: ['北大', 'PKU', 'pku'] },
  {
    id: 'ruc',
    zh: '中国人民大学',
    en: 'Renmin University of China',
    aliases: ['人大', '人民大学', 'RUC'],
  },
  { id: 'bnu', zh: '北京师范大学', en: 'Beijing Normal University', aliases: ['北师大', 'BNU'] },
  {
    id: 'muc',
    zh: '中央民族大学',
    en: 'Minzu University of China',
    aliases: ['中央民大', '民大', 'MUC'],
  },
  {
    id: 'ucas',
    zh: '中国科学院大学',
    en: 'University of Chinese Academy of Sciences',
    aliases: ['国科大', '中科院大学', 'UCAS'],
  },
  {
    id: 'buaa',
    zh: '北京航空航天大学',
    en: 'Beihang University',
    aliases: ['北航', 'BUAA', 'Beihang'],
  },
  {
    id: 'bit',
    zh: '北京理工大学',
    en: 'Beijing Institute of Technology',
    aliases: ['北理工', '北理', 'BIT'],
  },
  {
    id: 'ustb',
    zh: '北京科技大学',
    en: 'University of Science and Technology Beijing',
    aliases: ['北科大', '北科', 'USTB'],
  },
  {
    id: 'bupt',
    zh: '北京邮电大学',
    en: 'Beijing University of Posts and Telecommunications',
    aliases: ['北邮', 'BUPT'],
  },
  {
    id: 'bjtu',
    zh: '北京交通大学',
    en: 'Beijing Jiaotong University',
    aliases: ['北交大', '北交', 'BJTU'],
  },
  {
    id: 'buct',
    zh: '北京化工大学',
    en: 'Beijing University of Chemical Technology',
    aliases: ['北化', '北化工', 'BUCT'],
  },
  {
    id: 'cau',
    zh: '中国农业大学',
    en: 'China Agricultural University',
    aliases: ['中农', '中国农大', 'CAU'],
  },
  {
    id: 'bjfu',
    zh: '北京林业大学',
    en: 'Beijing Forestry University',
    aliases: ['北林', '北林大', 'BJFU'],
  },
  {
    id: 'cufe',
    zh: '中央财经大学',
    en: 'Central University of Finance and Economics',
    aliases: ['央财', '中央财大', 'CUFE'],
  },
  {
    id: 'uibe',
    zh: '对外经济贸易大学',
    en: 'University of International Business and Economics',
    aliases: ['对外经贸', '贸大', 'UIBE'],
  },
  {
    id: 'cupl',
    zh: '中国政法大学',
    en: 'China University of Political Science and Law',
    aliases: ['法大', '中国政法', 'CUPL'],
  },
  {
    id: 'bfsu',
    zh: '北京外国语大学',
    en: 'Beijing Foreign Studies University',
    aliases: ['北外', 'BFSU'],
  },
  {
    id: 'blcu',
    zh: '北京语言大学',
    en: 'Beijing Language and Culture University',
    aliases: ['北语', 'BLCU'],
  },
  {
    id: 'cuc',
    zh: '中国传媒大学',
    en: 'Communication University of China',
    aliases: ['中传', 'CUC'],
  },
  {
    id: 'bjut',
    zh: '北京工业大学',
    en: 'Beijing University of Technology',
    aliases: ['北工大', 'BJUT'],
  },
  {
    id: 'cugb',
    zh: '中国地质大学（北京）',
    en: 'China University of Geosciences (Beijing)',
    aliases: ['地大', '北京地大', 'CUGB'],
  },
  {
    id: 'cumtb',
    zh: '中国矿业大学（北京）',
    en: 'China University of Mining and Technology (Beijing)',
    aliases: ['矿大', '北京矿大', 'CUMTB'],
  },
  {
    id: 'cup',
    zh: '中国石油大学（北京）',
    en: 'China University of Petroleum (Beijing)',
    aliases: ['中石大', '北京石大', 'CUP', 'CUPB'],
  },
  {
    id: 'ncepu',
    zh: '华北电力大学',
    en: 'North China Electric Power University',
    aliases: ['华电', 'NCEPU'],
  },
  {
    id: 'ccmu',
    zh: '首都医科大学',
    en: 'Capital Medical University',
    aliases: ['首医', '首医大', 'CCMU'],
  },
  {
    id: 'pumc',
    zh: '北京协和医学院',
    en: 'Peking Union Medical College',
    aliases: ['协和', 'PUMC'],
  },
  {
    id: 'bucm',
    zh: '北京中医药大学',
    en: 'Beijing University of Chinese Medicine',
    aliases: ['北中医', 'BUCM'],
  },
  { id: 'cnu', zh: '首都师范大学', en: 'Capital Normal University', aliases: ['首师大', 'CNU'] },
  { id: 'bfa', zh: '北京电影学院', en: 'Beijing Film Academy', aliases: ['北电', 'BFA'] },
  {
    id: 'chntheatre',
    zh: '中央戏剧学院',
    en: 'The Central Academy of Drama',
    aliases: ['中戏', 'CAD'],
  },
  { id: 'cafa', zh: '中央美术学院', en: 'Central Academy of Fine Arts', aliases: ['央美', 'CAFA'] },
  {
    id: 'ccom',
    zh: '中央音乐学院',
    en: 'Central Conservatory of Music',
    aliases: ['央音', 'CCOM'],
  },
  {
    id: 'ccmusic',
    zh: '中国音乐学院',
    en: 'China Conservatory of Music',
    aliases: ['国音', 'CCMusic'],
  },
  { id: 'bda', zh: '北京舞蹈学院', en: 'Beijing Dance Academy', aliases: ['北舞', 'BDA'] },
] as const;

export type RegistrationUniversity = (typeof registrationUniversities)[number];
export type RegistrationUniversityId = RegistrationUniversity['id'];

export function getRegistrationUniversity(id: string | null | undefined) {
  return registrationUniversities.find((school) => school.id === id);
}

export function registrationUniversityForIdentity(id: string | null | undefined) {
  if (id === 'tsinghua') return getRegistrationUniversity('thu_town');
  if (id === 'pku') return getRegistrationUniversity('pku_town');
  return getRegistrationUniversity(id);
}

export function filterRegistrationUniversities(query: string) {
  const normalize = (value: string) => value.toLowerCase().replace(/[\s\-()（）]/g, '');
  const needle = normalize(query);
  return registrationUniversities.filter((school) =>
    [school.zh, school.en, school.id, ...school.aliases].some((name) =>
      normalize(name).includes(needle),
    ),
  );
}
