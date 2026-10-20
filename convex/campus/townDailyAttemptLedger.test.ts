import {
  appendRejectedDailySignature,
  canReviseRejectedDaily,
  currentComplexAttempts,
  emptyComplexStageAttempts,
  incrementComplexAttempt,
  townDailyContentSignature,
  type TownDailyComplexStageAttempts,
} from './townDailyAttemptLedger';

describe('Daily physical attempt ledger across factual revisions', () => {
  test('new ledgers are independent and every fixed stage starts at zero', () => {
    const first = emptyComplexStageAttempts();
    const second = emptyComplexStageAttempts();
    expect(first).toEqual({ story: 0, editor: 0, translate: 0, verify: 0, titleRepair: 0 });
    first.editor++;
    expect(second.editor).toBe(0);
  });

  test.each(['story', 'editor', 'translate', 'verify'] as const)(
    '%s never exceeds four physical requests across rewinds',
    (stage) => {
      let counters = emptyComplexStageAttempts();
      const original = { ...counters };
      for (let request = 1; request <= 4; request++) {
        const before = counters;
        counters = incrementComplexAttempt(stage, counters)!;
        expect(counters).not.toBe(before);
        expect(currentComplexAttempts(stage, counters)).toBe(request);
        for (const other of Object.keys(original).filter((key) => key !== stage))
          expect(counters[other as keyof typeof counters]).toBe(
            original[other as keyof typeof original],
          );
      }
      expect(incrementComplexAttempt(stage, counters)).toBeNull();
      expect(currentComplexAttempts(stage, counters)).toBe(4);
    },
  );

  test('two factual revisions spend the same editor, translation and verification balances', () => {
    let counters = emptyComplexStageAttempts();
    const spendRound = () => {
      for (const stage of ['editor', 'translate', 'verify'] as const)
        counters = incrementComplexAttempt(stage, counters)!;
    };
    counters = incrementComplexAttempt('story', counters)!;
    counters = incrementComplexAttempt('titleRepair', counters)!;
    spendRound();
    expect(canReviseRejectedDaily({ stage: 'verify', complexStageAttempts: counters })).toBe(true);
    spendRound();
    expect(
      canReviseRejectedDaily({
        stage: 'verify',
        complexStageAttempts: counters,
        factualRevisions: 1,
      }),
    ).toBe(true);
    spendRound();
    expect(counters).toEqual({ story: 1, editor: 3, translate: 3, verify: 3, titleRepair: 1 });
    expect(
      canReviseRejectedDaily({
        stage: 'verify',
        complexStageAttempts: counters,
        factualRevisions: 2,
      }),
    ).toBe(false);
    expect(incrementComplexAttempt('titleRepair', counters)).toBeNull();
  });

  test.each(['editor', 'translate', 'verify'] as const)(
    'an exhausted %s prevents a revision even when the other stages have room',
    (stage) => {
      const counters = { ...emptyComplexStageAttempts(), [stage]: 4 };
      expect(canReviseRejectedDaily({ stage: 'verify', complexStageAttempts: counters })).toBe(
        false,
      );
    },
  );

  test('story and title repair exhaustion do not block a revision that needs neither request', () => {
    const counters = { ...emptyComplexStageAttempts(), story: 4, titleRepair: 1 };
    expect(canReviseRejectedDaily({ stage: 'verify', complexStageAttempts: counters })).toBe(true);
    expect(incrementComplexAttempt('titleRepair', counters)).toBeNull();
  });

  test.each(['story', 'editor', 'translate', 'verify'] as const)(
    'a pinned %s stage retains its three-request cap',
    (stage) => {
      let counters = emptyComplexStageAttempts();
      for (let request = 0; request < 3; request++)
        counters = incrementComplexAttempt(stage, counters, 3)!;
      expect(incrementComplexAttempt(stage, counters, 3)).toBeNull();
      expect(currentComplexAttempts(stage, counters)).toBe(3);
    },
  );

  test('per-stage pinned caps allow only stages with actual remaining requests', () => {
    const counters = { ...emptyComplexStageAttempts(), editor: 2, translate: 3, verify: 3 };
    const run = { stage: 'verify', complexStageAttempts: counters };
    expect(canReviseRejectedDaily(run, { editor: 3, translate: 4, verify: 4 })).toBe(true);
    expect(canReviseRejectedDaily(run, { editor: 3, translate: 3, verify: 4 })).toBe(false);
    expect(canReviseRejectedDaily(run, 3)).toBe(false);
    expect(
      canReviseRejectedDaily(
        { ...run, complexStageAttempts: { ...counters, editor: 3 } },
        { editor: 3 },
      ),
    ).toBe(false);
  });

  test('legacy provider attempts are never promoted into an inferred new ledger', () => {
    expect(currentComplexAttempts('verify')).toBeUndefined();
    expect(incrementComplexAttempt('verify', undefined)).toBeNull();
    expect(canReviseRejectedDaily({ stage: 'verify' })).toBe(false);
    const legacy = { stage: 'verify', providerAttempts: 0, titleRepairAttempts: 0 };
    expect(canReviseRejectedDaily(legacy)).toBe(false);
  });

  test.each(['story', 'editor', 'translate', 'chat', 'publish', 'unknown'])(
    'cannot revise a rejected record at stage %s',
    (stage) =>
      expect(
        canReviseRejectedDaily({ stage, complexStageAttempts: emptyComplexStageAttempts() }),
      ).toBe(false),
  );

  test.each([-1, 0.5, NaN, Infinity, 2, 3])(
    'rejects an invalid or exhausted revision count %s',
    (factualRevisions) => {
      expect(
        canReviseRejectedDaily({
          stage: 'verify',
          complexStageAttempts: emptyComplexStageAttempts(),
          factualRevisions,
        }),
      ).toBe(false);
    },
  );

  test.each([
    { editor: -1 },
    { editor: 0.5 },
    { editor: NaN },
    { editor: Infinity },
    { editor: 5 },
    { titleRepair: 2 },
    { verify: undefined },
  ])('a malformed ledger fails closed instead of refunding attempts: %p', (invalid) => {
    const counters = {
      ...emptyComplexStageAttempts(),
      ...invalid,
    } as TownDailyComplexStageAttempts;
    expect(() => currentComplexAttempts('verify', counters)).toThrow(
      'TOWN_DAILY_ATTEMPT_LEDGER_INVALID',
    );
    expect(incrementComplexAttempt('verify', counters)).toBeNull();
    expect(canReviseRejectedDaily({ stage: 'verify', complexStageAttempts: counters })).toBe(false);
  });

  test('non-complex requests cannot reserve or read a complex balance', () => {
    expect(currentComplexAttempts('chat', emptyComplexStageAttempts())).toBeUndefined();
    expect(incrementComplexAttempt('chat', emptyComplexStageAttempts())).toBeNull();
  });
});

describe('Daily rejected content identity', () => {
  const paper = {
    title: { zh: '醒姐请求量斜光', en: 'Xingjie requests a measurement' },
    headline: {
      paragraphs: {
        zh: ['醒姐要求先测角度，尚未测量。'],
        en: ['Xingjie asks to measure the angle; she has not measured it.'],
      },
    },
    messages: [
      {
        residentKey: 'resident:linxing',
        text: { zh: '拿量角器测一下。', en: 'Measure it with a protractor.' },
      },
      {
        residentKey: 'resident:xuyan',
        text: { zh: '先把镜头盖扣上。', en: 'I will cap the lens first.' },
      },
    ],
    briefs: [],
  };

  test('sorted nested keys and string whitespace produce the same bounded identity', () => {
    const reordered = {
      briefs: [],
      messages: paper.messages.map((message) => ({
        text: { en: ` \n${message.text.en}\t`, zh: message.text.zh },
        residentKey: message.residentKey,
      })),
      headline: {
        paragraphs: {
          en: ['\tXingjie  asks\nto measure the angle; she has not measured it.\n'],
          zh: paper.headline.paragraphs.zh,
        },
      },
      title: { en: '  Xingjie\trequests  a measurement ', zh: paper.title.zh },
    };
    const signature = townDailyContentSignature(paper);
    expect(signature).toMatch(/^[0-9a-f]{16}$/);
    expect(townDailyContentSignature(reordered)).toBe(signature);
    expect(townDailyContentSignature(paper)).toBe(signature);
  });

  test.each([
    {
      label: 'actor',
      content: { ...paper, title: { ...paper.title, en: 'Xuyan requests a measurement' } },
    },
    {
      label: 'message speaker',
      content: {
        ...paper,
        messages: [{ ...paper.messages[0], residentKey: 'resident:xuyan' }, paper.messages[1]],
      },
    },
    { label: 'message order', content: { ...paper, messages: [...paper.messages].reverse() } },
    {
      label: 'concrete detail',
      content: { ...paper, title: { ...paper.title, en: 'Xingjie requests two measurements' } },
    },
    {
      label: 'completion',
      content: {
        ...paper,
        headline: {
          paragraphs: { ...paper.headline.paragraphs, en: ['Xingjie measured the angle.'] },
        },
      },
    },
  ])('a changed $label is new content rather than a whitespace-only rejudge', ({ content }) => {
    expect(townDailyContentSignature(content)).not.toBe(townDailyContentSignature(paper));
  });

  test('JSON value types and array order remain distinct', () => {
    expect(townDailyContentSignature({ value: 1 })).not.toBe(
      townDailyContentSignature({ value: '1' }),
    );
    expect(townDailyContentSignature({ value: false })).not.toBe(
      townDailyContentSignature({ value: null }),
    );
    expect(townDailyContentSignature(['first', 'second'])).not.toBe(
      townDailyContentSignature(['second', 'first']),
    );
    expect(townDailyContentSignature({ optional: undefined, value: 'same' })).toBe(
      townDailyContentSignature({ value: 'same' }),
    );
    expect(townDailyContentSignature(Array(2))).toBe(townDailyContentSignature([null, null]));
  });

  test('reused objects are valid, but cycles and non-JSON values fail without exposing content', () => {
    const shared = { text: 'saved fact' };
    expect(() => townDailyContentSignature({ first: shared, second: shared })).not.toThrow();
    const cyclic: any = { privateText: 'PRIVATE_CANARY' };
    cyclic.self = cyclic;
    for (const invalid of [
      cyclic,
      new Date(0),
      undefined,
      NaN,
      Infinity,
      { value: () => 'secret' },
    ])
      expect(() => townDailyContentSignature(invalid)).toThrow(
        /^TOWN_DAILY_CONTENT_SIGNATURE_INVALID$/,
      );
  });

  test('content identity has explicit size, depth and node bounds', () => {
    expect(() => townDailyContentSignature('x'.repeat(262_145))).toThrow(
      'TOWN_DAILY_CONTENT_SIGNATURE_INVALID',
    );
    let deep: unknown = null;
    for (let depth = 0; depth < 66; depth++) deep = [deep];
    expect(() => townDailyContentSignature(deep)).toThrow('TOWN_DAILY_CONTENT_SIGNATURE_INVALID');
    expect(() => townDailyContentSignature(Array(20_001).fill(null))).toThrow(
      'TOWN_DAILY_CONTENT_SIGNATURE_INVALID',
    );
  });

  test('rejected signatures are immutable, deduplicated and capped at two without dropping history', () => {
    const first = townDailyContentSignature(paper);
    const second = townDailyContentSignature({
      ...paper,
      briefs: [{ title: 'A new supported brief' }],
    });
    const third = townDailyContentSignature({ ...paper, briefs: [{ title: 'Another revision' }] });
    const original = [first];
    const history = appendRejectedDailySignature(original, second)!;
    expect(original).toEqual([first]);
    expect(history).toEqual([first, second]);
    expect(appendRejectedDailySignature(history, first)).toEqual(history);
    expect(appendRejectedDailySignature(history, third)).toBeNull();
    expect(history).toEqual([first, second]);
    expect(appendRejectedDailySignature(undefined, first)).toEqual([first]);
  });

  test('an unchanged rejected edition is still found after key and whitespace changes', () => {
    const first = townDailyContentSignature(paper);
    const history = appendRejectedDailySignature(undefined, first)!;
    const reformatted = {
      ...paper,
      title: { ...paper.title, en: ' Xingjie   requests\n a measurement ' },
    };
    expect(history).toContain(townDailyContentSignature(reformatted));
    expect(appendRejectedDailySignature(history, townDailyContentSignature(reformatted))).toEqual([
      first,
    ]);
  });

  test.each([
    { prior: undefined, next: 'not-a-signature' },
    { prior: ['bad'], next: '0123456789abcdef' },
    {
      prior: ['0123456789abcdef', '1123456789abcdef', '2123456789abcdef'],
      next: '3123456789abcdef',
    },
  ])('malformed signature histories cannot authorize another rejection: %p', ({ prior, next }) => {
    expect(appendRejectedDailySignature(prior, next)).toBeNull();
  });
});
