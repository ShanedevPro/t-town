export type IntroScene = 'real' | 'drowsy' | 'pixel' | 'exit' | 'campus' | 'ground' | 'mystery';
export type IntroFormat = 'landscape' | 'portrait';
export type IntroLanguage = 'zh' | 'en';

export const introScenes: IntroScene[] = [
  'real',
  'drowsy',
  'pixel',
  'exit',
  'campus',
  'ground',
  'mystery',
];
const files = {
  landscape: {
    real: '01-classroom-real-landscape',
    drowsy: '02-classroom-drowsy-landscape',
    pixel: '03-class-ended-pixel-landscape',
    exit: '04-leaving-classroom-pixel-landscape',
    campus: '05-auditorium-lawn-pixel-landscape',
    ground: '06-lawn-egg-closeup-pixel-landscape',
    mystery: '07-seated-bear-hazy-v2',
  },
  portrait: {
    real: '01-classroom-real-portrait',
    drowsy: '01-classroom-real-portrait',
    pixel: '03-class-ended-pixel-portrait',
    exit: '04-leaving-classroom-pixel-portrait',
    campus: '05-auditorium-lawn-pixel-portrait',
    ground: '06-lawn-egg-closeup-pixel-portrait',
    mystery: '07-seated-bear-hazy-portrait',
  },
};
export const introAsset = (file: string) =>
  `${import.meta.env.BASE_URL.replace(/\/$/, '')}/assets/entry-intro/v1/${file}`;
export const introImage = (scene: IntroScene, format: IntroFormat) =>
  introAsset(`${files[format][scene]}.webp`);

export const introCopy = {
  zh: {
    firstTime: '第一次来',
    returning: '已有账号',
    choiceTitle: '欢迎来到 T-Town',
    explore: '先逛逛',
    back: '返回',
    skip: '跳过片头',
    loading: '正在准备故事…',
    retry: '重试',
    failed: '画面暂时没有加载出来。',
    travel: '稍后，大礼堂前',
    real: [
      '你低头记下「记忆 → 智能体」，笔尖慢慢停了下来。老师的声音渐渐远了，眼皮越来越沉……就闭一会儿眼睛吧。',
      '闭上眼睛',
    ],
    drowsy: ['', ''],
    pixel: ['你睁开眼，桌椅和黑板竟都变成了像素。同学们开始收拾书包。好像已经下课了。', '收好东西'],
    exit: ['你背起包，跟着同学走向门口。也许出去看看，就能弄明白这是怎么回事。', '出去走走'],
    campus: [
      '走着走着，你来到了大礼堂前。熟悉的圆顶和草坪，也变成了像素。等等，路边的草丛里似乎藏着什么……',
      '走近一点',
    ],
    ground: [
      '一颗奶油色的蛋，蛋壳上印着蓝色的小 T。你刚靠近，里面似乎有什么轻轻动了一下。',
      '轻敲彩蛋',
    ],
    mystery: [
      '眼前还是亮晃晃的。再睁眼时，你发现自己坐在草地上。大礼堂若隐若现，裂开的蛋壳里，有个小小的身影……它好像正看着你。',
      '遇见我的伙伴',
    ],
    inspect: ['蓝色的小 T 印在蛋壳上。你正看着它，蛋里又传来一点轻轻的动静。', '轻敲彩蛋'],
    examine: '看看小 T',
  },
  en: {
    firstTime: 'First time',
    returning: 'Already registered',
    choiceTitle: 'Welcome to T-Town',
    explore: 'Explore first',
    back: 'Back',
    skip: 'Skip intro',
    loading: 'Preparing your story…',
    retry: 'Try again',
    failed: 'This scene could not load.',
    travel: 'A little later, by the Great Auditorium',
    real: [
      'You write “Memory → Agent,” then your pen slows to a stop. The lecturer’s voice drifts away. Your eyelids grow heavy… Just close your eyes for a moment.',
      'Close your eyes',
    ],
    drowsy: ['', ''],
    pixel: [
      'You open your eyes. The desks and blackboard have turned into pixels. Your classmates are packing their bags. Class must be over.',
      'Pack up',
    ],
    exit: [
      'You shoulder your bag and follow your classmates toward the door. Maybe a look outside will help you make sense of this.',
      'Take a walk',
    ],
    campus: [
      'You find yourself by the Great Auditorium. The familiar dome and lawn are pixelated too. Wait… is something hiding in the grass beside the path?',
      'Walk closer',
    ],
    ground: [
      'It’s a cream-colored egg with a little blue T on the shell. As you approach, something seems to stir inside.',
      'Tap the egg',
    ],
    mystery: [
      'You blink in the bright light. You’re sitting on the grass, the Great Auditorium hazy in the distance. A tiny shape sits inside the cracked egg… It seems to be looking at you.',
      'Meet my companion',
    ],
    inspect: [
      'There’s a little blue T on the shell. As you look at it, you hear another faint rustle inside.',
      'Tap the egg',
    ],
    examine: 'Examine the little T',
  },
} as const;
