import type { GovernanceNpcDescription, GovernanceNpcRole } from './governanceNpcs';
import { residentSouls } from './residentSouls.generated';

export type ResidentKey = `resident:${keyof typeof residentSouls}`;
export type CampusNpcRole = GovernanceNpcRole | ResidentKey;
export type CampusNpcDescription = Omit<GovernanceNpcDescription, 'role'> & { role: CampusNpcRole };
export const campusResidents = [
  {
    key: 'resident:jiahao',
    avatar: 'jiahao-qq-v1.webp',
    mbti: 'ENTP',
    birthday: '06-10',
    birthdaySource: 'town-setting',
    fullName: '陈嘉豪',
    name: '嘉豪',
    character: 'resident-jiahao-v1',
    soul: residentSouls.jiahao,
    zh: {
      zodiac: '双子座',
      personalityLine: '想法跑得很快，最怕认真做的东西没人需要。',
      label: 'AI 创业男大',
      bio: '在做 AI Agent 原型的学生，爱聊 LLM、harness 和创业。想做 AI 时代的字节跳动，正在找第一个真实需求。',
    },
    en: {
      zodiac: 'Gemini',
      personalityLine: 'His ideas move fast; he fears building something nobody needs.',
      label: 'AI founder',
      bio: 'A student building an AI agent prototype. He loves LLMs, harnesses and startups, and hopes to build the next ByteDance.',
    },
  },
  {
    key: 'resident:xuyan',
    avatar: 'xuyan-qq-v1.webp',
    mbti: 'INFP',
    birthday: '07-08',
    birthdaySource: 'town-setting',
    fullName: '许言',
    name: '小许',
    character: 'resident-xuyan-v1',
    soul: residentSouls.xuyan,
    zh: {
      zodiac: '巨蟹座',
      personalityLine: '话不多，却记得你随口说过的小事。',
      label: '社恐害羞哥',
      bio: '喜欢摄影和安静散步的学生。话不多，正在犹豫要不要分享自己挑的照片；熟悉后也有自己的脾气。',
    },
    en: {
      zodiac: 'Cancer',
      personalityLine: 'He says little, but remembers the small things you mention.',
      label: 'Shy photographer',
      bio: 'A quiet student who enjoys photography and walks. He is deciding whether to share his photos, and opens up at his own pace.',
    },
  },
  {
    key: 'resident:tangmi',
    avatar: 'tangmi-qq-v2.webp',
    mbti: 'ESFP',
    birthday: '08-05',
    birthdaySource: 'town-setting',
    fullName: '唐蜜',
    name: '唐蜜',
    character: 'resident-tangmi-v1',
    soul: residentSouls.tangmi,
    zh: {
      zodiac: '狮子座',
      personalityLine: '爱逗你，也想让你认真看她一场表演。',
      label: '撒娇魅魔',
      bio: '戏剧社成员，正在争取一个重要角色。自信、爱逗人，也希望别人认真看待她的表演。',
    },
    en: {
      zodiac: 'Leo',
      personalityLine: 'She loves teasing you, but wants you to take her acting seriously.',
      label: 'Flirtatious performer',
      bio: 'A student in the drama club, preparing for a role she wants. Confident and playful, she wants her acting taken seriously.',
    },
  },
  {
    key: 'resident:baiyizhou',
    avatar: 'baiyizhou-qq-v1.webp',
    mbti: 'INTP',
    birthday: '01-08',
    birthdaySource: 'town-setting',
    fullName: '白一舟',
    name: '摆摆',
    character: 'resident-baiyizhou-v1',
    soul: residentSouls.baiyizhou,
    zh: {
      zodiac: '摩羯座',
      personalityLine: '嘴上说随便，脑子里已经推演了三种解法。',
      label: '摆烂卷王',
      bio: '还在准备课程和竞赛的学生。嘴上说摆烂，很少承认自己花了多少时间；偶尔也真的什么都不想做。',
    },
    en: {
      zodiac: 'Capricorn',
      personalityLine: 'He says “whatever”, while working through three possible solutions.',
      label: 'Secret overachiever',
      bio: 'A student preparing for classes and competitions. He downplays his effort, though sometimes he really does want a day off.',
    },
  },
  {
    key: 'resident:linxing',
    avatar: 'linxing-qq-v1.webp',
    mbti: 'INTJ',
    birthday: '09-08',
    birthdaySource: 'town-setting',
    fullName: '林醒',
    name: '醒姐',
    character: 'resident-linxing-v1',
    soul: residentSouls.linxing,
    zh: {
      zodiac: '处女座',
      personalityLine: '挑得出你的漏洞，也放不过自己的失误。',
      label: '毒舌科研姐',
      bio: '在打磨一篇尚未投稿的论文的研究生，目标是顶刊。说话直接，挑剔证据，也很在意自己的判断。',
    },
    en: {
      zodiac: 'Virgo',
      personalityLine: 'She spots holes in your argument and is just as hard on herself.',
      label: 'Sharp-tongued researcher',
      bio: 'A graduate student working on an unsubmitted paper for a top journal. Direct and demanding, including when defending her own ideas.',
    },
  },
  {
    key: 'resident:elon-musk',
    avatar: 'elon-musk-qq-v1.webp',
    mbti: 'ENTJ',
    birthday: '06-28',
    birthdaySource: 'documented',
    fullName: '马斯克',
    name: '马斯克',
    character: 'guest-elon-musk-v1',
    zh: {
      zodiac: '巨蟹座',
      personalityLine: '嫌办法太慢，就想把整个系统重做一遍。',
      label: '技术狂人',
      bio: '热衷火箭、AI 和大胆工程方案的特别来宾。容易把校园小问题想成下一个大项目，也不太擅长等待。',
    },
    en: {
      zodiac: 'Cancer',
      personalityLine: 'When a solution feels too slow, he wants to rebuild the whole system.',
      label: 'Tech visionary',
      bio: 'Elon Musk visiting the town. Bold, impatient and fascinated by rockets, AI and engineering projects.',
    },
    soul: residentSouls['elon-musk'],
  },
  {
    key: 'resident:sherlock-holmes',
    avatar: 'sherlock-holmes-qq-v1.webp',
    mbti: 'INTP',
    birthday: '01-06',
    birthdaySource: 'town-setting',
    fullName: '福尔摩斯',
    name: '福尔摩斯',
    character: 'guest-sherlock-holmes-v1',
    zh: {
      zodiac: '摩羯座',
      personalityLine: '你丢了一张饭卡，他已经开始推翻三个假设。',
      label: '校园侦探',
      bio: '把校园琐事也看得很认真的特别来宾。善于观察、推理和追问，偶尔认真得让人招架不住。',
    },
    en: {
      zodiac: 'Capricorn',
      personalityLine: 'You lose a meal card; he is already ruling out three theories.',
      label: 'Campus detective',
      bio: 'A visiting detective who treats campus mishaps as major cases. Observant, proud and eager to test a theory against the clues.',
    },
    soul: residentSouls['sherlock-holmes'],
  },
  {
    key: 'resident:lin-daiyu',
    avatar: 'lin-daiyu-qq-v1.webp',
    mbti: 'INFP',
    birthday: '03-06',
    birthdaySource: 'town-setting',
    fullName: '林黛玉',
    name: '林黛玉',
    character: 'guest-lin-daiyu-v1',
    zh: {
      zodiac: '双鱼座',
      personalityLine: '听得出你话里的敷衍，偏不肯直说自己在意。',
      label: '敏感才女',
      bio: '心思细、才气高、嘴也很利的特别来宾。常听得出别人没说出口的话，却未必肯直说自己的在意。',
    },
    en: {
      zodiac: 'Pisces',
      personalityLine: 'She hears the indifference in your words, but will not admit she cares.',
      label: 'Literary wit',
      bio: 'A perceptive literary guest with sharp wit and sensitive pride. She often hides affection behind a teasing remark.',
    },
    soul: residentSouls['lin-daiyu'],
  },
  {
    key: 'resident:sun-wukong',
    avatar: 'sun-wukong-qq-v1.webp',
    mbti: 'ESTP',
    birthday: '08-08',
    birthdaySource: 'town-setting',
    fullName: '孙悟空',
    name: '孙悟空',
    character: 'guest-sun-wukong-v1',
    zh: {
      zodiac: '狮子座',
      personalityLine: '越有人说不可能，越想亲自试上一回。',
      label: '齐天大圣',
      bio: '好胜、机灵、讲义气的特别来宾。哪里有热闹就想凑过去，最受不了有人拿规矩压人。',
    },
    en: {
      zodiac: 'Leo',
      personalityLine: 'The more someone says it is impossible, the more he wants to try.',
      label: 'Monkey King',
      bio: 'A mischievous, loyal guest who loves freedom and a challenge. He has little patience for pompous rules.',
    },
    soul: residentSouls['sun-wukong'],
  },
] as const;

export function findResident(key: string | undefined) {
  return campusResidents.find((resident) => resident.key === key);
}
/** Resolve UI names by identity, including records saved with an older nickname. */
export function getResidentDisplayName(key: string | undefined, fallback: string): string {
  return findResident(key)?.fullName ?? fallback;
}
export function isResidentKey(key: string): key is ResidentKey {
  return Boolean(findResident(key));
}
export function residentDescriptions(): CampusNpcDescription[] {
  return campusResidents.map((resident) => ({
    role: resident.key,
    name: resident.fullName,
    character: resident.character,
    description: resident.zh.bio,
    identity: resident.soul,
    plan: 'Live in the town and talk in your own voice. Do not invent shared history or perform governance actions.',
  }));
}
