import type { Doc } from '../_generated/dataModel';
import {
  assertTownDailyQuoteAttribution,
  assertTownDailyConversationQuotes,
  assertTownDailyEditorialQuotes,
  recordedTownDailyQuotes,
} from './townDailyQuoteProvenance';
import { classifyTownDailyFailure } from './townDailyFailures';
import { assertTownChatNovelty } from './townDailyChatNovelty';

type Story = NonNullable<Doc<'townDailyEditions'>['story']>;
const story = (text = '醒姐终于抬头：“情绪到位，但逻辑断了。”'): Story => ({
  main: { title: '讨论排练', text, residents: ['resident:linxing', 'resident:tangmi'] },
  minor: [],
  commitments: [],
});
const said = (residentKey: string, text: string) => ({ residentKey, text });

test.each([
  ['resident:linxing', '唐蜜，你那句“逻辑断了”倒是比我的红笔准。'],
  ['resident:linxing', '唐蜜，你那句“逻辑断了”确实准，下次排练记得把因果也理顺。'],
  ['resident:tangmi', '你直接把我那句“逻辑断了”钉在耻辱柱上了。'],
])('rejects the reproduced earlier-quote speaker transfer: %s %s', (speaker, text) => {
  expect(() => assertTownDailyQuoteAttribution(story(), [], speaker, text)).toThrow(
    'TOWN_DAILY_QUOTE_ATTRIBUTION',
  );
});

test('the rule follows the saved actor and wording, rather than a fixture phrase', () => {
  const source = story('孙悟空拍了拍桌子：“纸桥不能承重。”');
  expect(recordedTownDailyQuotes(source)).toEqual([
    {
      quoteId: 'quote-1',
      residentKey: 'resident:sun-wukong',
      text: '纸桥不能承重。',
      field: 'story.main.text',
    },
  ]);
  expect(() =>
    assertTownDailyQuoteAttribution(
      source,
      [],
      'resident:tangmi',
      '我那句“纸桥不能承重”还是有用的。',
    ),
  ).toThrow('TOWN_DAILY_QUOTE_ATTRIBUTION');
  expect(() =>
    assertTownDailyQuoteAttribution(
      source,
      [],
      'resident:sun-wukong',
      '我那句“纸桥不能承重”是提醒。',
    ),
  ).not.toThrow();
});

test.each([
  ['resident:tangmi', '醒姐，你那句“逻辑断了”让我想起剧本。'],
  ['resident:linxing', '我那句“情绪到位，但逻辑断了”只针对台词。'],
  ['resident:tangmi', '林醒那句“逻辑断了”不是否定情绪。'],
  ['resident:tangmi', '这不是唐蜜那句“逻辑断了”，是醒姐的批评。'],
  ['resident:tangmi', '不要把这当成唐蜜那句“逻辑断了”。'],
])('preserves correct ownership and explicit corrections: %s %s', (speaker, text) => {
  expect(() => assertTownDailyQuoteAttribution(story(), [], speaker, text)).not.toThrow();
});

test.each([
  '醒姐嫌逻辑断，我还没改好。',
  '醒姐说“逻辑断了”，我得回去看看。',
  '醒姐说逻辑断了，我也这么想。',
  '醒姐那句“逻辑断了”让我脸红。',
  '我那句“逻辑断了”让大家沉默。',
  '这不是唐蜜那句“逻辑断了”。',
])('a reference, paraphrase or mistaken self-credit does not grant ownership: %s', (text) => {
  expect(() =>
    assertTownDailyQuoteAttribution(
      story(),
      [said('resident:tangmi', text)],
      'resident:linxing',
      '唐蜜，你那句“逻辑断了”提醒了我。',
    ),
  ).toThrow('TOWN_DAILY_QUOTE_ATTRIBUTION');
});

test.each([
  '逻辑断了，我自己也看出来了。',
  '我现在也直说：“逻辑断了。”',
  '我之前提到醒姐的批评，现在我自己也说：“逻辑断了。”',
  '这不是唐蜜那句“逻辑断了”。但我现在重新直说：“逻辑断了。”',
])('independent new wording reuse can support a later reference: %s', (text) => {
  expect(() => assertTownDailyQuoteAttribution(story(), [], 'resident:tangmi', text)).not.toThrow();
  const prior = [said('resident:tangmi', text)];
  expect(() =>
    assertTownDailyQuoteAttribution(
      story(),
      prior,
      'resident:linxing',
      '唐蜜，你那句“逻辑断了”说得直。',
    ),
  ).not.toThrow();
  expect(() =>
    assertTownDailyQuoteAttribution(
      story(),
      prior,
      'resident:tangmi',
      '我那句“逻辑断了”是自己的判断。',
    ),
  ).not.toThrow();
});

test('a mistaken speaker transfer cannot become evidence by repetition or acceptance', () => {
  expect(() =>
    assertTownDailyConversationQuotes(story(), [
      said('resident:tangmi', '醒姐嫌逻辑断，我得再琢磨一下。'),
      said('resident:linxing', '唐蜜，你那句“逻辑断了”比我的红笔准。'),
      said('resident:tangmi', '我那句“逻辑断了”还是太直接了。'),
    ]),
  ).toThrow('TOWN_DAILY_QUOTE_ATTRIBUTION');
});

test('editorial speech is tied to story or an actual independent Night Chat utterance', () => {
  const wrong = { headline: { paragraphs: ['唐蜜说：“逻辑断了。”'] }, messages: [] };
  expect(() => assertTownDailyEditorialQuotes(story(), [], wrong)).toThrow(
    'TOWN_DAILY_QUOTE_ATTRIBUTION',
  );
  expect(() =>
    assertTownDailyEditorialQuotes(story(), [], {
      headline: { paragraphs: ['林醒说：“逻辑断了。”'] },
    }),
  ).not.toThrow();
  expect(() =>
    assertTownDailyEditorialQuotes(
      story(),
      [said('resident:tangmi', '我现在也说：“逻辑断了。”')],
      wrong,
    ),
  ).not.toThrow();
});

const source25 = [
  said(
    'resident:linxing',
    '嘉豪，别把没组织的散步硬包装成需求。我这进度条还没跑完，没空听你编故事。',
  ),
  said(
    'resident:jiahao',
    '行，我闭嘴。醒姐说得对，没数据硬套harness确实像编故事。我回去把草图撕了。',
  ),
];

test.each([
  '被醒姐以“没数据硬套harness像编故事”驳回后，嘉豪准备再想想。',
  '被醒姐以“没数据硬套harness确实像编故事”驳回后，嘉豪准备再想想。',
  '嘉豪承认“没数据硬套harness像编故事”，于是重新考虑。',
  '嘉豪说：“没数据硬套harness非常像编故事。”',
])('source25 editorial quotations reject wrong speakers or inserted/omitted words: %s', (text) => {
  expect(() =>
    assertTownDailyEditorialQuotes(undefined, source25, {
      headline: { paragraphs: [text] },
    }),
  ).toThrow('TOWN_DAILY_QUOTE_ATTRIBUTION');
});

test.each([
  '嘉豪承认：“没数据硬套harness确实像编故事。”',
  '嘉豪承认“没数据硬套harness确实像编故事”，于是重新考虑。',
  '被醒姐以“别把没组织的散步硬包装成需求”驳回后，嘉豪承认自己的问题。',
  '醒姐用“没空听你编故事”回应，嘉豪重新考虑。',
  '陈嘉豪说：“没数据硬套harness确实像编故事。”',
])('source25 exact speaker-owned utterances remain valid: %s', (text) => {
  expect(() =>
    assertTownDailyEditorialQuotes(undefined, source25, {
      headline: { paragraphs: [text] },
    }),
  ).not.toThrow();
});

test.each([
  '醒姐那句“先看因果再谈情绪”提醒了我。',
  '醒姐说先看因果再谈情绪，我还得想想。',
  '醒姐指出先看因果再谈情绪，我还得想想。',
  '醒姐告诉我先看因果再谈情绪，我还得想想。',
])(
  'a listener reporting another Night Chat speaker cannot become that fragment author: %s',
  (report) => {
    const messages = [
      said('resident:linxing', '先看因果再谈情绪，不要跳过依据。'),
      said('resident:tangmi', report),
    ];
    expect(() =>
      assertTownDailyEditorialQuotes(undefined, messages, {
        headline: { paragraphs: ['唐蜜说：“先看因果再谈情绪。”'] },
      }),
    ).toThrow('TOWN_DAILY_QUOTE_ATTRIBUTION');
    expect(() =>
      assertTownDailyEditorialQuotes(undefined, messages, {
        headline: { paragraphs: ['醒姐说：“先看因果再谈情绪。”'] },
      }),
    ).not.toThrow();
  },
);

test('concept labels, unquoted paraphrases and new NPC fiction are outside the strict editorial quote gate', () => {
  const messages = [...source25, said('resident:jiahao', '我现在也直说：“先看因果再谈情绪。”')];
  expect(() =>
    assertTownDailyEditorialQuotes(undefined, messages, {
      headline: {
        paragraphs: [
          '嘉豪把“无目的散步”当作草图的主题。醒姐以“数据”为标准看待草图。醒姐驳回缺少数据的包装，嘉豪承认像在编故事。',
        ],
      },
    }),
  ).not.toThrow();
  expect(() =>
    assertTownDailyEditorialQuotes(undefined, messages, {
      headline: { paragraphs: ['嘉豪说：“先看因果再谈情绪。”'] },
    }),
  ).not.toThrow();
  expect(() =>
    assertTownDailyQuoteAttribution(
      undefined,
      [],
      'resident:jiahao',
      '我现在直说：“先看因果再谈情绪。”',
    ),
  ).not.toThrow();
});

test('an unmatched editorial utterance fails closed, while explicit denial adds no positive attribution', () => {
  expect(() =>
    assertTownDailyEditorialQuotes(undefined, [], {
      headline: { paragraphs: ['醒姐说：“草图可以明天再画。”'] },
    }),
  ).toThrow('TOWN_DAILY_QUOTE_ATTRIBUTION');
  expect(() =>
    assertTownDailyEditorialQuotes(undefined, [], {
      headline: {
        paragraphs: [
          '并非醒姐说“草图可以明天再画”，这是旁人的误会。醒姐没有表示“草图可以明天再画”。醒姐没有说：“草图可以明天再画。”醒姐未曾表示：“草图可以明天再画。”',
        ],
      },
    }),
  ).not.toThrow();
});

test('recognized editorial speech cannot bypass the binding window through an overlong quotation', () => {
  const publicText = '这段公开对话的引用必须保持原说话人和全部文字'.repeat(24);
  const atLimit = publicText.slice(0, 240);
  expect(() =>
    assertTownDailyEditorialQuotes(undefined, [said('resident:linxing', atLimit)], {
      headline: { paragraphs: [`醒姐说：“${atLimit}”`] },
    }),
  ).not.toThrow();
  for (const length of [241, 481]) {
    const fragment = publicText.slice(0, length);
    expect(() =>
      assertTownDailyEditorialQuotes(undefined, [said('resident:linxing', fragment)], {
        headline: { paragraphs: [`被醒姐以“${fragment}”驳回。`] },
      }),
    ).toThrow('TOWN_DAILY_QUOTE_ATTRIBUTION');
    expect(() =>
      assertTownDailyEditorialQuotes(undefined, [], {
        headline: { paragraphs: [`醒姐以“${fragment}”为草图主题。`] },
      }),
    ).not.toThrow();
  }
});

test('discarding a quoted concept cannot fabricate a continuous speaker-owned fragment', () => {
  expect(() =>
    assertTownDailyEditorialQuotes(
      undefined,
      [said('resident:jiahao', '先看“只是标签”证据再谈结果。')],
      { headline: { paragraphs: ['嘉豪说：“先看证据再谈结果。”'] } },
    ),
  ).toThrow('TOWN_DAILY_QUOTE_ATTRIBUTION');
});

test('common greetings, unknown wording and ambiguous references remain semantic-review work', () => {
  expect(recordedTownDailyQuotes(story('醒姐说：“你好。”'))).toEqual([]);
  expect(recordedTownDailyQuotes(story('醒姐对唐蜜说：“先看因果，再谈情绪。”'))).toEqual([]);
  expect(recordedTownDailyQuotes(story('唐蜜听见醒姐说：“先看因果，再谈情绪。”'))).toEqual([]);
  expect(() =>
    assertTownDailyQuoteAttribution(story(), [], 'resident:tangmi', '你那句“逻辑断了”很直接。'),
  ).not.toThrow();
  expect(() =>
    assertTownDailyQuoteAttribution(story(), [], 'resident:tangmi', '我那句“别急着排练”就是建议。'),
  ).not.toThrow();
});

test('all actual story speakers remain eligible when they independently used the same words', () => {
  const source = story('醒姐说：“逻辑断了。”唐蜜也说：“逻辑断了。”');
  expect(() =>
    assertTownDailyQuoteAttribution(
      source,
      [],
      'resident:tangmi',
      '我那句“逻辑断了”是自己的判断。',
    ),
  ).not.toThrow();
});

test('quote metadata is bounded, immutable and stable across fields', () => {
  const source = story();
  source.minor.push({
    title: '纸桥',
    text: '孙悟空说：“纸桥不能承重。”',
    residents: ['resident:sun-wukong'],
  });
  const quotes = recordedTownDailyQuotes(source);
  expect(quotes.map((quote) => [quote.quoteId, quote.field])).toEqual([
    ['quote-1', 'story.main.text'],
    ['quote-2', 'story.minor[0].text'],
  ]);
  expect(Object.isFrozen(quotes)).toBe(true);
  expect(quotes.every(Object.isFrozen)).toBe(true);
  expect(recordedTownDailyQuotes(story('醒姐说：“先问原因。”'.repeat(24)))).toHaveLength(24);
  expect(() => recordedTownDailyQuotes(story('醒姐说：“先问原因。”'.repeat(25)))).toThrow(
    'TOWN_DAILY_QUOTE_PROVENANCE_LIMIT',
  );
  expect(classifyTownDailyFailure(new Error('TOWN_DAILY_QUOTE_ATTRIBUTION'))).toBe(
    'invalid_output',
  );
  expect(classifyTownDailyFailure(new Error('TOWN_DAILY_QUOTE_PROVENANCE_LIMIT'))).toBe(
    'invalid_output',
  );
});

test('recurring closing advice with a new assignment is not alone a whole-contribution duplicate', () => {
  const earlier =
    '行，就停在这儿。没看到的别硬编，有推导断层就是事实。马斯克，既然小许指出了断点，你先别急着跑脚本，把那个变量的定义补全了再谈接口。唐蜜，你那句“逻辑断了”倒是比我的红笔准，下次排练记得把台词里的因果也理顺。';
  const later =
    '马斯克既然肯等，那就别光嘴上说。我先把那个变量的定义补上，推导接回前文。唐蜜，你那句“逻辑断了”确实准，下次排练记得把台词里的因果也理顺，别只顾情绪。';
  expect(() =>
    assertTownChatNovelty(later, 'resident:linxing', [said('resident:linxing', earlier)]),
  ).not.toThrow();
  expect(() => assertTownDailyQuoteAttribution(story(), [], 'resident:linxing', later)).toThrow(
    'TOWN_DAILY_QUOTE_ATTRIBUTION',
  );
});
