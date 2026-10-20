import { assertEnglishDailyText, translationNames } from './townDailyTranslationNames';

test('protects overlapping and punctuation-containing nicknames without recursively replacing tokens', () => {
  const names = translationNames(['树影', '树影读者', 'Quiet Reader', 'A+B']);
  const masked = names.protect({ paragraphs: ['树影读者和树影见到Quiet Reader与A+B。'] });
  expect(masked.paragraphs[0]).not.toContain('树影');
  const restored = names.restorePairs({
    paragraphs: { zh: ['树影读者和树影见到Quiet Reader与A+B。'], en: masked.paragraphs },
  });
  expect(restored.paragraphs.en).toEqual(restored.paragraphs.zh);
});

test('restores each bilingual field and rejects translated, missing, duplicated or moved identifiers', () => {
  const names = translationNames(['树影读者', 'Quiet Reader']);
  const masked = names.protect('树影读者');
  expect(
    names.restorePairs({ text: { zh: '树影读者提出想法。', en: `${masked} proposed an idea.` } })
      .text.en,
  ).toBe('树影读者 proposed an idea.');
  // An older in-flight response preserving the literal name remains compatible.
  expect(
    names.restorePairs({ zh: '树影读者提出想法。', en: '树影读者 proposed an idea.' }).en,
  ).toBe('树影读者 proposed an idea.');
  for (const en of [
    'Tree Shadow Reader proposed an idea.',
    'Someone proposed an idea.',
    `${masked} and ${masked}.`,
    'Quiet Reader proposed an idea.',
    '__TOWN_STUDENT_999__',
  ])
    expect(() => names.restorePairs({ zh: '树影读者提出想法。', en })).toThrow(
      'TOWN_DAILY_TRANSLATION_NICKNAME',
    );
  expect(() =>
    names.restorePairs({
      zh: ['树影读者提出想法。', '居民听着。'],
      en: ['A proposal.', `${masked} listened.`],
    }),
  ).toThrow();
});

test('does not replace a short Latin name inside ordinary words', () => {
  const names = translationNames(['Ann']);
  expect(names.protect('Announcement by Ann.')).toBe('Announcement by __TOWN_STUDENT_0__.');
});

test.each(['Quiet Reader问了图书馆时间。', '我想起Quiet Reader的问题。'])(
  'protects Latin nicknames directly beside Chinese text: %s',
  (zh) => {
    const names = translationNames(['Quiet Reader']);
    const masked = names.protect(zh);
    expect(masked).toContain('__TOWN_STUDENT_0__');
    expect(names.restorePairs({ zh, en: '__TOWN_STUDENT_0__ asked about library hours.' }).en).toBe(
      'Quiet Reader asked about library hours.',
    );
    for (const en of ['Someone asked about library hours.', '__TOWN_STUDENT_1__ asked.']) {
      expect(() => names.restorePairs({ zh, en })).toThrow('TOWN_DAILY_TRANSLATION_NICKNAME');
    }
  },
);

test('token-like legal names and short names inside tokens remain compatible', () => {
  const names = translationNames(['Ann', '__TOWN_STUDENT_1__', 'TOWN']);
  const zh = 'Ann and __TOWN_STUDENT_1__ met TOWN。';
  const masked = names.protect(zh);
  expect(names.restorePairs({ zh, en: masked }).en).toBe(zh);
  expect(names.restorePairs({ zh, en: zh }).en).toBe(zh);
});

test('English text preserves Chinese student nicknames while rejecting untranslated prose and NPC names', () => {
  const names = ['树影读者', 'Quiet Reader'];
  expect(() =>
    assertEnglishDailyText(
      {
        headline: {
          paragraphs: {
            zh: ['小许想分享照片。'],
            en: ['Xuyan considered sharing photos with 树影读者.'],
          },
        },
      },
      names,
    ),
  ).not.toThrow();
  for (const en of [
    '小许 considered sharing photos.',
    'They shared a 默契.',
    '树影读者 asked about 角度.',
  ]) {
    expect(() =>
      assertEnglishDailyText({ messages: [{ text: { zh: '原文', en } }] }, names),
    ).toThrow('TOWN_DAILY_TRANSLATION_LANGUAGE');
  }
});
