import { findResident, type ResidentKey } from '../../../data/campusResidents';
import type { InteractiveArtwork } from './showcaseInteraction';

const base = `${(import.meta.env?.BASE_URL ?? '/ai-town/').replace(/\/$/, '')}/assets/characters/showcase`;
const avatarBase = `${(import.meta.env?.BASE_URL ?? '/ai-town/').replace(/\/$/, '')}/assets/characters/avatars`;
const captions: Record<ResidentKey, { zh: string; en: string }> = {
  'resident:jiahao': {
    zh: '有个新点子，想和你一起试试。',
    en: 'A new idea. Shall we try it together?',
  },
  'resident:xuyan': { zh: '慢慢说，我在认真听。', en: 'Take your time. I am listening.' },
  'resident:tangmi': { zh: '把今天的故事，说给我听。', en: 'Tell me the story of your day.' },
  'resident:baiyizhou': { zh: '先歇一会儿，再一起出发。', en: 'A little rest, then we go again.' },
  'resident:linxing': {
    zh: '问题可以难，话可以直说。',
    en: 'Hard questions. Honest conversation.',
  },
  'resident:elon-musk': { zh: '大胆想，然后动手做。', en: 'Think big. Then build.' },
  'resident:sherlock-holmes': {
    zh: '每个细节，都藏着一个故事。',
    en: 'Every detail holds a story.',
  },
  'resident:lin-daiyu': { zh: '一页书，一句心事。', en: 'A page of poetry. A quiet thought.' },
  'resident:sun-wukong': {
    zh: '走，去看看更大的天地。',
    en: 'Come along. There is more to explore.',
  },
};

export const residentArtwork = Object.fromEntries(
  Object.entries(captions).map(([id, caption]) => {
    const slug = id.replace('resident:', '');
    const resident = findResident(id)!;
    return [
      id,
      {
        avatarUrl: `${avatarBase}/${resident.avatar}`,
        illustrationUrl: `${base}/${slug}.webp`,
        caption,
      },
    ];
  }),
) as Record<
  ResidentKey,
  {
    avatarUrl: string;
    illustrationUrl: string;
    caption: { zh: string; en: string };
    interactive?: InteractiveArtwork;
  }
>;

const interactionBase = `${base}/interactive/jiahao`;
residentArtwork['resident:jiahao'].interactive = {
  canvas: { width: 800, height: 1800 },
  states: {
    neutral: `${interactionBase}/idle-v1.webp`,
    thinking: `${interactionBase}/thinking-v1.webp`,
    happy: `${interactionBase}/emotions/happy-v1.webp`,
    shy: `${interactionBase}/emotions/shy-v1.webp`,
    proud: `${interactionBase}/emotions/proud-v1.webp`,
    attentive: `${interactionBase}/emotions/attentive-v1.webp`,
    annoyed: `${interactionBase}/emotions/annoyed-v1.webp`,
  },
  actions: {
    head: {
      label: { zh: '摸头', en: 'Head touch' },
      state: 'shy',
      announcement: {
        zh: '陈嘉豪红着脸，笑着把手放到脑后。',
        en: 'Jiahao blushes with a playful smile, his hand behind his head.',
      },
    },
    shoulder: {
      label: { zh: '拍肩', en: 'Shoulder tap' },
      state: 'attentive',
      announcement: {
        zh: '陈嘉豪转向你，认真地听着。',
        en: 'Jiahao turns toward you and listens attentively.',
      },
    },
    highfive: {
      label: { zh: '击掌', en: 'High-five' },
      state: 'happy',
      announcement: {
        zh: '陈嘉豪笑着举起手，准备与你击掌。',
        en: 'Jiahao grins and offers his palm for a high-five.',
      },
    },
    compliment: {
      label: { zh: '夸夸', en: 'Praise' },
      state: 'proud',
      announcement: {
        zh: '陈嘉豪扬起下巴，得意地指向自己。',
        en: 'Jiahao lifts his chin and gestures proudly toward himself.',
      },
    },
    tease: {
      label: { zh: '逗逗', en: 'Tease' },
      state: 'annoyed',
      announcement: {
        zh: '陈嘉豪挑起眉毛，佯装不满地瞥向你。',
        en: 'Jiahao raises an eyebrow with playful indignation.',
      },
    },
  },
};

// All residents share the reviewed controls; their portraits keep their own personalities.
const stateNames = [
  'neutral',
  'happy',
  'shy',
  'proud',
  'attentive',
  'annoyed',
  'thinking',
] as const;
for (const [id, art] of Object.entries(residentArtwork)) {
  if (id === 'resident:jiahao') continue;
  const slug = id.replace('resident:', '');
  const name = findResident(id)!.fullName;
  const moodBase = `${base}/interactive/${slug}/emotions`;
  art.interactive = {
    canvas: { width: 800, height: 1800 },
    states: Object.fromEntries(
      stateNames.map((state) => [state, `${moodBase}/${state}-v1.webp`]),
    ) as InteractiveArtwork['states'],
    actions: {
      head: {
        label: { zh: '摸头', en: 'Head touch' },
        state: 'shy',
        announcement: { zh: `${name}露出有些害羞的神情。`, en: `${name} looks a little shy.` },
      },
      shoulder: {
        label: { zh: '拍肩', en: 'Shoulder tap' },
        state: 'attentive',
        announcement: { zh: `${name}转向你，认真地听着。`, en: `${name} listens attentively.` },
      },
      highfive: {
        label: { zh: '击掌', en: 'High-five' },
        state: 'happy',
        announcement: {
          zh: `${name}笑着举起手，准备与你击掌。`,
          en: `${name} smiles and offers a high-five.`,
        },
      },
      compliment: {
        label: { zh: '夸夸', en: 'Praise' },
        state: 'proud',
        announcement: { zh: `${name}露出得意的微笑。`, en: `${name} looks quietly proud.` },
      },
      tease: {
        label: { zh: '逗逗', en: 'Tease' },
        state: 'annoyed',
        announcement: {
          zh: `${name}挑起眉毛，佯装不满。`,
          en: `${name} responds with playful indignation.`,
        },
      },
    },
  };
}

export const residentShowcaseBackground = `${base}/campus-golden.webp`;

export function getResidentArtwork(id: string) {
  return residentArtwork[id as ResidentKey];
}
