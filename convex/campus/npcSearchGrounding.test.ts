import {
  discoverSearchPageLinks,
  extractSearchPageText,
  normalizePageText,
  parseSearchRequirementPlan,
  recoverSearchSourceExcerpt,
  SEARCH_ANSWER_VERIFICATION_RULES,
  SEARCH_REQUIREMENT_PLANNING_RULES,
  SEARCH_PAGE_LIMIT,
  SEARCH_PAGE_TEXT_LIMIT,
  SEARCH_CLAIM_LIMIT,
  validateSearchAnswerEvidence,
  verificationSearchPages,
  type SearchPageEvidence,
} from './npcSearchGrounding';

describe('bounded policy link discovery', () => {
  const base = 'https://lib.tsinghua.edu.cn/';
  test('follows actual visitor links before a rules index and removes duplicates/fragments', () => {
    const html = `<a href='/gk/gzzd.htm'>规章制度</a><a href='/info/1114/2614.htm#entry'>参观管理办法</a><a href='/info/1114/2614.htm'>访客</a><a href='/info/1115/5809.htm'>校外读者</a><a href='/news/1'>News</a>`;
    expect(discoverSearchPageLinks(html, base, 'visitor admission')).toEqual([
      'https://lib.tsinghua.edu.cn/info/1114/2614.htm',
      'https://lib.tsinghua.edu.cn/info/1115/5809.htm',
      'https://lib.tsinghua.edu.cn/gk/gzzd.htm',
    ]);
    expect(discoverSearchPageLinks(html, base, 'Find new music')).toEqual([]);
  });
  test('refuses credentials, ports, unsafe schemes and outside source scope', () => {
    const html = `<a href='https://outside.example/a'>Visitor</a><a href='https://tsinghua.edu.cn.evil.example/a'>Visitor</a><a href='http://lib.tsinghua.edu.cn/a'>Visitor</a><a href='https://user:pass@lib.tsinghua.edu.cn/a'>Visitor</a><a href='https://lib.tsinghua.edu.cn:9443/a'>Visitor</a><a href='javascript:alert(1)'>Visitor</a><a href='https://www.tsinghua.edu.cn/a'>Visitor</a>`;
    expect(discoverSearchPageLinks(html, base, '访客')).toEqual(['https://www.tsinghua.edu.cn/a']);
    expect(discoverSearchPageLinks(html, 'https://public.example/', 'visitor')).toEqual([]);
  });

  test('follows the observed English homepage and index links without guessing a policy path', () => {
    const query =
      'Search official Tsinghua University library pages for visitor service information.';
    const homepage = `<a href="http://lib.tsinghua.edu.cn">中文</a><a href="About_the_Library/Rules_and_Regulations.htm">Rules and Regulations</a><a href="info/1021/1472.htm">International Services</a><a href="About_the_Library/Rules_and_Regulations.htm">Rules and Regulations</a>`;
    const [index] = discoverSearchPageLinks(homepage, `${base}en/`, query);
    expect(index).toBe(`${base}en/About_the_Library/Rules_and_Regulations.htm`);
    expect(discoverSearchPageLinks(homepage, `${base}en/`, query)).toHaveLength(1);
    const rules = `<a href="Rules_and_Regulations.htm">Rules and Regulations</a><a href="../info/1018/1166.htm">Entrance Rules for Tsinghua University Library(Trial)</a><a href="../info/1018/1107.htm">Visitor Regulations</a>`;
    expect(discoverSearchPageLinks(rules, index, query)[0]).toBe(`${base}en/info/1018/1107.htm`);
    expect(SEARCH_PAGE_LIMIT).toBe(3);
  });
});

const sourceUrl = 'https://lib.tsinghua.edu.cn/visitors.htm';
const pageText =
  'Visitor admission: visitors must register in advance. Reference desk assistance is available on weekdays.';
const evidence: SearchPageEvidence[] = [{ url: sourceUrl, text: pageText }];
const validClaim = {
  text: 'Visitors must register in advance.',
  sourceUrl,
  quote: 'visitors must register in advance.',
};
const verdict = (changes: Record<string, unknown> = {}) =>
  JSON.stringify({
    supported: true,
    complete: true,
    answersQuery: true,
    permissionRoutes: [],
    requiredConditions: [],
    claims: [validClaim],
    ...changes,
  });

test('a bounded atomic-claim partition keeps exact source and whole-answer checks', () => {
  expect(SEARCH_CLAIM_LIMIT).toBe(16);
  const claims = Array.from({ length: 17 }, (_, i) => ({
    pageId: 'page-1',
    text: `Rule ${i + 1} requires prior approval.`,
    quote: `Rule ${i + 1} requires prior approval.`,
  }));
  const pages = [{ url: sourceUrl, text: claims.map((c) => c.quote).join(' ') }];
  const sixteen = claims.slice(0, 16);
  const answer = sixteen.map((c) => c.text).join(' ');
  expect(() =>
    validateSearchAnswerEvidence(verdict({ claims: sixteen }), pages, answer),
  ).not.toThrow();
  expect(() =>
    validateSearchAnswerEvidence(verdict({ claims }), pages, claims.map((c) => c.text).join(' ')),
  ).toThrow();
  expect(() =>
    validateSearchAnswerEvidence(
      verdict({ claims: sixteen }),
      pages,
      answer + ' Unsupported conclusion.',
    ),
  ).toThrow();
  expect(() =>
    validateSearchAnswerEvidence(verdict({ claims: [...sixteen].reverse() }), pages, answer),
  ).toThrow();
  expect(() =>
    validateSearchAnswerEvidence(
      verdict({
        claims: [
          { ...sixteen[0], quote: 'A fabricated permission statement.' },
          ...sixteen.slice(1),
        ],
      }),
      pages,
      answer,
    ),
  ).toThrow();
});
test('oversized verdicts fail before JSON recovery', () => {
  expect(() =>
    validateSearchAnswerEvidence(' '.repeat(32_768) + verdict(), evidence, validClaim.text),
  ).toThrow(/bounded size/);
});

describe('server-assigned verification page identities', () => {
  test('assigns stable bounded IDs in supplied order without mutating fetched evidence', () => {
    const fetched = Array.from({ length: SEARCH_PAGE_LIMIT + 1 }, (_, index) => ({
      url: `https://public.example/page/${index + 1}`,
      text: `Public page ${index + 1} evidence.`,
    }));
    const before = JSON.stringify(fetched);
    const pages = verificationSearchPages(fetched);
    expect(pages).toEqual(
      fetched.slice(0, 3).map((page, index) => ({ pageId: `page-${index + 1}`, ...page })),
    );
    expect(verificationSearchPages(fetched)).toEqual(pages);
    expect(JSON.stringify(fetched)).toBe(before);
    expect(pages[0]).not.toBe(fetched[0]);
    expect(verificationSearchPages([])).toEqual([]);
  });

  test('copies only public page evidence and replaces any inherited page IDs', () => {
    const fetched = [
      {
        url: sourceUrl,
        text: pageText,
        pageId: 'page-3',
        owner: 'PRIVATE_OWNER_CANARY',
        messages: [{ text: 'PRIVATE_MESSAGE_CANARY' }],
        privateContext: 'PRIVATE_CONTEXT_CANARY',
      },
    ];
    const pages = verificationSearchPages(fetched);
    expect(pages).toEqual([{ pageId: 'page-1', url: sourceUrl, text: pageText }]);
    expect(JSON.stringify(pages)).not.toContain('PRIVATE_');
  });

  test('requests page IDs while retaining necessary admission qualifications and quote scope', () => {
    expect(SEARCH_ANSWER_VERIFICATION_RULES).toContain('"pageId":');
    expect(SEARCH_ANSWER_VERIFICATION_RULES).not.toContain('"sourceUrl":');
    expect(SEARCH_ANSWER_VERIFICATION_RULES).toContain(
      'Do not generate, predict or reconstruct a sourceUrl',
    );
    expect(SEARCH_ANSWER_VERIFICATION_RULES).toContain(
      'If an ID is required together with either alumni proof',
    );
    expect(SEARCH_ANSWER_VERIFICATION_RULES).toContain('proof to present or leave at reception');
    expect(SEARCH_ANSWER_VERIFICATION_RULES).toContain('VERBATIM CONTINUOUS');
  });

  test('retains the observed service, frequency and organizer review requirements', () => {
    // Prompt requirements are not evidence that a model will obey them. The live
    // 1214/1215 case below remains a failed manual-quality regression for root to rerun.
    expect(SEARCH_ANSWER_VERIFICATION_RULES).toContain('Check each conjoined clause');
    expect(SEARCH_ANSWER_VERIFICATION_RULES).toContain('Telephone/reference-desk hours apply only');
    expect(SEARCH_ANSWER_VERIFICATION_RULES).toContain('does not establish that it was one-off');
    expect(SEARCH_ANSWER_VERIFICATION_RULES).toContain('every Thursday with several sessions');
    expect(SEARCH_ANSWER_VERIFICATION_RULES).toContain(
      'International Student and Scholar Center must not become International Student Center',
    );
    expect(SEARCH_ANSWER_VERIFICATION_RULES).toContain('Selecting one directly relevant');
    expect(SEARCH_ANSWER_VERIFICATION_RULES).toContain('Do not require unstated conditions');
    expect(SEARCH_ANSWER_VERIFICATION_RULES).toContain('Cover the ENTIRE original answer');
    expect(SEARCH_ANSWER_VERIFICATION_RULES).toContain('urgent-need exception');
    expect(SEARCH_ANSWER_VERIFICATION_RULES).toContain('BEFORE entry');
    expect(SEARCH_ANSWER_VERIFICATION_RULES).toContain('fully translated');
  });
});

describe('saved English source-clause regression remains closed', () => {
  // Private saved evidence: search-en-1-grounding-source-clauses-direct-retry,
  // provider responses1214/1215. The answer used telephone hours as library
  // hours, called a March weekly programme "one-off", and shortened a formal
  // organizer. Verdict1215 incorrectly marked it supported; the server rejected
  // its stitched quote. These short public excerpts are guard fixtures, not a
  // deterministic semantic proof or a replacement for the preserved live failure.
  const weeklyQuote =
    'Every Thursday afternoon throughout March, international freshmen from all over the world visited the West Library, North Library and Old Library in groups.';
  const fetched = [
    {
      url: 'https://lib.tsinghua.edu.cn/en/',
      text: 'Call: 62782137 Service time: Monday through Sunday 8:00-22:00',
    },
    {
      url: 'https://lib.tsinghua.edu.cn/en/info/1021/1472.htm',
      text: weeklyQuote,
    },
  ];

  test('a negative semantic verdict cannot be rescued by a real quote on the right page', () => {
    const claim = {
      pageId: 'page-2',
      text: 'That was a one-off programme run jointly with the Graduate Union and International Student Center.',
      quote: weeklyQuote,
    };
    expect(() =>
      validateSearchAnswerEvidence(
        verdict({ supported: false, claims: [claim] }),
        fetched,
        validClaim.text,
      ),
    ).toThrow('not fully supported');
    expect(() =>
      validateSearchAnswerEvidence(
        verdict({ answersQuery: false, claims: [claim] }),
        fetched,
        validClaim.text,
      ),
    ).toThrow('not fully supported');
  });

  test('a positive model verdict cannot introduce an unavailable stitched source excerpt', () => {
    const quote =
      'jointly organized by the Graduate Union of Tsinghua University, the International Student and Scholar Center, and Tsinghua University Library... The activity not only helped international freshmen fully unlock library resources and quickly adapt to campus academic life';
    expect(() =>
      validateSearchAnswerEvidence(
        verdict({ claims: [{ pageId: 'page-2', text: 'That was a one-off programme.', quote }] }),
        fetched,
        validClaim.text,
      ),
    ).toThrow('does not occur');
  });
});

describe('search claim page ID binding', () => {
  const pages = [
    { url: 'https://public.example/first', text: 'The first page requires prior registration.' },
    { url: 'https://public.example/second', text: 'The second page requires written approval.' },
    { url: 'https://public.example/third', text: 'The third page excludes individual admission.' },
  ];
  const claimFor = (index: number) => ({
    pageId: `page-${index + 1}`,
    text: pages[index].text,
    quote: pages[index].text,
  });

  test('binds each server-assigned ID to its actual page, without a model-generated URL', () => {
    expect(() =>
      validateSearchAnswerEvidence(
        verdict({ claims: pages.map((_, index) => claimFor(index)) }),
        pages,
        pages.map((page) => page.text).join(' '),
      ),
    ).not.toThrow();
    expect(() =>
      validateSearchAnswerEvidence(
        verdict({ claims: [claimFor(1)] }),
        verificationSearchPages(pages),
        pages[1].text,
      ),
    ).not.toThrow();
  });

  test('accepts both identities only when the URL matches the selected page exactly', () => {
    expect(() =>
      validateSearchAnswerEvidence(
        verdict({ claims: [{ ...claimFor(1), sourceUrl: pages[1].url }] }),
        pages,
        pages[1].text,
      ),
    ).not.toThrow();
    for (const sourceUrl of [pages[0].url, `${pages[1].url}/`, `${pages[1].url}#policy`])
      expect(() =>
        validateSearchAnswerEvidence(
          verdict({ claims: [{ ...claimFor(1), sourceUrl }] }),
          pages,
          validClaim.text,
        ),
      ).toThrow('does not occur');
  });

  test('does not fall back to another page when the ID is valid but the quote is elsewhere', () => {
    expect(() =>
      validateSearchAnswerEvidence(
        verdict({ claims: [{ ...claimFor(1), pageId: 'page-1' }] }),
        pages,
        validClaim.text,
      ),
    ).toThrow('does not occur');
    expect(() =>
      validateSearchAnswerEvidence(
        verdict({ claims: [{ ...claimFor(1), pageId: 'page-1', sourceUrl: pages[1].url }] }),
        pages,
        validClaim.text,
      ),
    ).toThrow('does not occur');
  });

  test('rejects an unknown page even when the supplied legacy URL would otherwise match', () => {
    expect(() =>
      validateSearchAnswerEvidence(
        verdict({ claims: [{ ...claimFor(0), pageId: 'page-3', sourceUrl: pages[0].url }] }),
        pages.slice(0, 2),
        validClaim.text,
      ),
    ).toThrow('does not occur');
  });

  test.each([
    null,
    1,
    1.5,
    {},
    true,
    '1',
    'page-0',
    'page-4',
    'page--1',
    'page-1.5',
    'page-1.0',
    'page-01',
    'page-1e0',
    'page-NaN',
    'page-Infinity',
    'page-9007199254740992',
    'PAGE-1',
    'page-1 ',
    ' page-1',
    'page-1\n',
    'page-١',
  ])('rejects malformed or out-of-range page identity without URL fallback: %p', (pageId) => {
    expect(() =>
      validateSearchAnswerEvidence(
        verdict({ claims: [{ ...claimFor(0), pageId, sourceUrl: pages[0].url }] }),
        pages,
        validClaim.text,
      ),
    ).toThrow('lacks an exact source excerpt');
  });

  test('requires an identity and rejects malformed URL fields even with a valid page ID', () => {
    const { pageId: _, ...unbound } = claimFor(0);
    expect(() =>
      validateSearchAnswerEvidence(verdict({ claims: [unbound] }), pages, validClaim.text),
    ).toThrow('lacks an exact source excerpt');
    for (const sourceUrl of [null, 1, {}, ''])
      expect(() =>
        validateSearchAnswerEvidence(
          verdict({ claims: [{ ...claimFor(0), sourceUrl }] }),
          pages,
          validClaim.text,
        ),
      ).toThrow();
  });

  test('does not expose or accept a page beyond the three supplied verification pages', () => {
    const fourth = {
      url: 'https://public.example/fourth',
      text: 'Fourth page admission evidence.',
    };
    const fetched = [...pages, fourth];
    expect(verificationSearchPages(fetched)).toHaveLength(3);
    expect(() =>
      validateSearchAnswerEvidence(
        verdict({ claims: [{ pageId: 'page-4', text: fourth.text, quote: fourth.text }] }),
        fetched,
        validClaim.text,
      ),
    ).toThrow();
    expect(() =>
      validateSearchAnswerEvidence(
        verdict({ claims: [{ sourceUrl: fourth.url, text: fourth.text, quote: fourth.text }] }),
        fetched,
        validClaim.text,
      ),
    ).toThrow('does not occur');
  });

  test('does not accept a quote from an earlier search reusing the same request-local ID', () => {
    const firstSearch = verdict({ claims: [claimFor(0)] });
    expect(() => validateSearchAnswerEvidence(firstSearch, pages, pages[0].text)).not.toThrow();
    expect(() =>
      validateSearchAnswerEvidence(firstSearch, pages.slice(1), validClaim.text),
    ).toThrow('does not occur');
  });

  test('retains boolean, claim-count and exact excerpt bounds for page ID verdicts', () => {
    const claim = claimFor(0);
    for (const field of ['supported', 'complete', 'answersQuery'])
      expect(() =>
        validateSearchAnswerEvidence(
          verdict({ claims: [claim], [field]: false }),
          pages,
          validClaim.text,
        ),
      ).toThrow('not fully supported');
    const spans = Array.from({ length: 8 }, (_, index) => `Public condition ${index + 1}.`);
    const eight = spans.map((text) => ({ ...claim, text, quote: text }));
    expect(() =>
      validateSearchAnswerEvidence(
        verdict({ claims: eight }),
        [{ url: pages[0].url, text: spans.join(' ') }],
        spans.join(' '),
      ),
    ).not.toThrow();
    expect(() =>
      validateSearchAnswerEvidence(
        verdict({ claims: Array(SEARCH_CLAIM_LIMIT + 1).fill(claim) }),
        pages,
        validClaim.text,
      ),
    ).toThrow('not fully supported');
    for (const quote of ['too short', 'x'.repeat(1801), 'Everyone enters without registration.'])
      expect(() =>
        validateSearchAnswerEvidence(
          verdict({ claims: [{ ...claim, quote }] }),
          pages,
          validClaim.text,
        ),
      ).toThrow();
    const twelve = 'abcdefghijkl';
    expect(() =>
      validateSearchAnswerEvidence(
        verdict({ claims: [{ ...claim, quote: twelve }] }),
        [{ url: pages[0].url, text: twelve }],
        claim.text,
      ),
    ).not.toThrow();
  });

  test('retains continuous exact recovery and never stitches fragments across page IDs', () => {
    const first = 'Visitors must register in advance.';
    const last = 'Group visits require written approval.';
    const claim = { pageId: 'page-1', text: first, quote: `${first}…${last}` };
    expect(() =>
      validateSearchAnswerEvidence(
        verdict({ claims: [claim] }),
        [{ url: pages[0].url, text: `${first} Individuals are not admitted. ${last}` }],
        first,
      ),
    ).not.toThrow();
    expect(() =>
      validateSearchAnswerEvidence(
        verdict({ claims: [claim] }),
        [
          { url: pages[0].url, text: first },
          { url: pages[1].url, text: last },
        ],
        validClaim.text,
      ),
    ).toThrow('does not occur');
  });

  test('reproduces verdict1122 URL hallucination and accepts the same quote bound by page ID', () => {
    const currentPolicyUrl = 'https://lib.tsinghua.edu.cn/info/1114/2614.htm';
    const oldPolicyUrl = 'https://lib.tsinghua.edu.cn/info/1059/2684.htm';
    const quote = '本馆一般不接待校外个人入馆参观。';
    const text = '图书馆一般不接待校外个人参观。';
    const fetched = [
      { url: 'https://lib.tsinghua.edu.cn/', text: '清华大学图书馆公共首页。' },
      { url: 'https://lib.tsinghua.edu.cn/gk/gzzd.htm', text: '清华大学图书馆参观接待管理办法。' },
      { url: currentPolicyUrl, text: quote },
    ];
    expect(() =>
      validateSearchAnswerEvidence(
        verdict({ claims: [{ text, quote, sourceUrl: oldPolicyUrl }] }),
        fetched,
        validClaim.text,
      ),
    ).toThrow('does not occur');
    expect(() =>
      validateSearchAnswerEvidence(
        verdict({ claims: [{ text, quote, pageId: 'page-3' }] }),
        fetched,
        text,
      ),
    ).not.toThrow();
    expect(() =>
      validateSearchAnswerEvidence(
        verdict({ claims: [{ text, quote, pageId: 'page-3', sourceUrl: oldPolicyUrl }] }),
        fetched,
        validClaim.text,
      ),
    ).toThrow('does not occur');
  });
});

describe('complete original search answer coverage', () => {
  const first = 'Visitors with an urgent research need must register before entry.';
  const second = 'The access card is valid only on its issue date.';
  const last = 'Visitors must commit to following the rules before entry.';
  const page = { url: sourceUrl, text: `${first} ${second} ${last}` };
  const claim = (text: string, quote = text) => ({ pageId: 'page-1', text, quote });
  const claims = [claim(first), claim(second), claim(last)];
  const answer = `${first} ${second} ${last}`;
  const check = (spans: unknown[], original: string) =>
    validateSearchAnswerEvidence(verdict({ claims: spans }), [page], original);

  test('accepts exact ordered spans with only whitespace outside or between them', () => {
    expect(() => check(claims, `\n\t${first}\r\n ${second}\t${last}\n`)).not.toThrow();
    expect(() => check([claim(answer)], answer)).not.toThrow();
    expect(() => check(claims, first + second + last)).not.toThrow();
  });

  test('preserves exact Chinese clauses and punctuation without requiring spaces', () => {
    const sentences = ['如有急迫需求须先联系。', '临时阅览证在办理当天有效。'];
    const original = sentences.join('');
    const fetched = [{ url: sourceUrl, text: original }];
    // Each short answer span can quote the complete continuous source context.
    const spans = sentences.map((text) => ({ pageId: 'page-1', text, quote: original }));
    expect(() =>
      validateSearchAnswerEvidence(verdict({ claims: spans }), fetched, original),
    ).not.toThrow();
    expect(() =>
      validateSearchAnswerEvidence(
        verdict({ claims: [{ ...spans[0], text: sentences[0].replace('。', '.') }, spans[1]] }),
        fetched,
        original,
      ),
    ).toThrow('cover the original answer');
  });

  test.each(['', ' \n\t', undefined, null, 42])(
    'rejects absent or empty original answer: %p',
    (original) => {
      expect(() => check(claims, original as string)).toThrow('must contain original text');
    },
  );

  test.each([
    { name: 'introduction', spans: claims.slice(1) },
    { name: 'middle condition', spans: [claims[0], claims[2]] },
    { name: 'conclusion', spans: claims.slice(0, 2) },
    { name: 'all but easiest claim', spans: [claims[0]] },
  ])('rejects a positive verdict omitting the $name', ({ spans }) => {
    expect(() => check(spans, answer)).toThrow('cover the original answer');
  });

  test.each(
    [
      [claim(first.replace('urgent ', ''), first), claims[1], claims[2]],
      [claim(first.replace('Visitors', 'visitors'), first), claims[1], claims[2]],
      [claim(first.replace(' must ', '  must '), first), claims[1], claims[2]],
      [claim('Every visitor can enter without approval.', first), claims[1], claims[2]],
    ].map((spans) => ({ spans })),
  )('rejects paraphrased or fabricated spans even with exact real quotes: %p', ({ spans }) => {
    expect(() => check(spans, answer)).toThrow('cover the original answer');
  });

  test('rejects reordered, duplicated and overlapping spans', () => {
    expect(() => check([claims[1], claims[0], claims[2]], answer)).toThrow(
      'cover the original answer',
    );
    expect(() => check([claims[0], claims[0], claims[1], claims[2]], answer)).toThrow(
      'cover the original answer',
    );
    expect(() => check([claims[0], claims[0]], `${first} ${first}`)).toThrow(
      'cover the original answer',
    );
    const overlap = claim(`${first.slice(-20)} ${second}`, `${first} ${second}`);
    expect(() => check([claims[0], overlap, claims[2]], answer)).toThrow(
      'cover the original answer',
    );
  });

  test('does not treat punctuation, conjunctions or commentary between claims as whitespace', () => {
    for (const gap of [';', ' and ', '—therefore anyone can enter—', '\u200b'])
      expect(() => check(claims, `${first}${gap}${second} ${last}`)).toThrow(
        'cover the original answer',
      );
    expect(() => check(claims, `${answer} Done.`)).toThrow('cover the original answer');
  });

  test('retains page binding and semantic rejection even when coverage is complete', () => {
    expect(() => check([{ ...claims[0], pageId: 'page-2' }, ...claims.slice(1)], answer)).toThrow(
      'does not occur',
    );
    expect(() =>
      check(
        [{ ...claims[0], quote: 'Everyone can enter without any approval.' }, ...claims.slice(1)],
        answer,
      ),
    ).toThrow('does not occur');
    expect(() =>
      validateSearchAnswerEvidence(verdict({ claims, supported: false }), [page], answer),
    ).toThrow('not fully supported');
  });

  test('rejects saved verdict1340 that omitted EN1 closing generalization', () => {
    const first =
      'Tsinghua Library generally does not admit individual non-Tsinghua visitors for tours.';
    const second =
      'Organizations arranging group visits must contact the General Office (综合办公室) in advance and provide a 来访公函或所在单位介绍信; after the library agrees, they may enter.';
    const conclusion =
      'That covers the visitor route—individuals outside the university cannot simply walk in to look around.';
    const policy = [
      '本馆一般不接待校外个人入馆参观。',
      '国内外单位组织参观本馆，须提前与综合办公室联系，提供来访公函或所在单位介绍信，经本馆同意后，可入馆参观。',
    ];
    const raw = verdict({
      claims: [
        { pageId: 'page-1', text: first, quote: policy[0] },
        { pageId: 'page-1', text: second, quote: policy[1] },
      ],
    });
    expect(() =>
      validateSearchAnswerEvidence(
        raw,
        [{ url: sourceUrl, text: policy.join(' ') }],
        `${first} ${second} ${conclusion}`,
      ),
    ).toThrow('cover the original answer');
    // This structural gate does not prove translation, subgroup conditions or
    // semantics. Saved EN1/EN2 remain manual failures pending root's live retest.
  });
});

describe('evidence-first permission route conditions', () => {
  // This is the saved1351/1352 omission: the English facts are individually
  // quoted, but the urgent-research route omits approval and permit issuance.
  const documents = '校外人员如确有查找资料的急迫需求，须持所在单位介绍信及本人身份证来馆进行联系';
  const letterValidity = '介绍信有效期为一周，以开具介绍信日期为时间起点。';
  const approval = '经本馆同意办理临时阅览证后，方可入馆查找文献资料。';
  const cardValidity = '第五条临时阅览证在办理当天有效。';
  const commitment = '第九条凭临时阅览证入馆的校外人员必须事先了解并承诺遵守本馆的各项规定。';
  const source = `${documents}，${letterValidity}${approval} ${cardValidity} ${commitment}`;
  const pages = [{ url: sourceUrl, text: source }];
  const urgent =
    'External persons with urgent research needs must bring a letter of introduction from their work unit plus their own ID card; the letter of introduction is valid for one week from the date of issue, and the temporary reading card is valid only on the day it is issued.';
  const before =
    "Before entering with a temporary reading card, visitors must learn and commit to following the library's regulations.";
  const approvalSpan = 'Entry requires library approval and issuance of a temporary reading card.';
  const condition = (quote: string, answerSpan: unknown, routeId = 'route-1') => ({
    routeId,
    pageId: 'page-1',
    quote,
    answerSpan,
  });
  const requirements = (approvalAnswerSpan: unknown) => [
    condition(documents, urgent.split(';')[0] + ';'),
    condition(
      letterValidity,
      'the letter of introduction is valid for one week from the date of issue,',
    ),
    condition(approval, approvalAnswerSpan),
    condition(cardValidity, 'the temporary reading card is valid only on the day it is issued.'),
    condition(commitment, before),
  ];
  const rawFor = (original: string, changes: Record<string, unknown> = {}) =>
    verdict({
      claims: [{ pageId: 'page-1', text: original, quote: source }],
      permissionRoutes: ['route-1'],
      requiredConditions: requirements(approvalSpan),
      ...changes,
    });

  test('rejects an emitted absent approval condition despite positive claim booleans and full answer coverage', () => {
    const original = `${urgent} ${before}`;
    for (const answerSpan of [null, undefined, approvalSpan])
      expect(() =>
        validateSearchAnswerEvidence(
          rawFor(original, { requiredConditions: requirements(answerSpan) }),
          pages,
          original,
        ),
      ).toThrow('omits a reported required condition');
  });

  test('accepts an explicitly corrected full route with every reported condition bound to evidence and answer', () => {
    const original = `${urgent} ${approvalSpan} ${before}`;
    expect(() => validateSearchAnswerEvidence(rawFor(original), pages, original)).not.toThrow();
  });

  test('requires condition rows for every declared permission route', () => {
    const original = `${urgent} ${approvalSpan} ${before}`;
    expect(() =>
      validateSearchAnswerEvidence(rawFor(original, { requiredConditions: [] }), pages, original),
    ).toThrow('permission route lacks required conditions');
    expect(() =>
      validateSearchAnswerEvidence(
        rawFor(original, { permissionRoutes: ['route-1', 'route-2'] }),
        pages,
        original,
      ),
    ).toThrow('permission route lacks required conditions');
    expect(() =>
      validateSearchAnswerEvidence(rawFor(original, { permissionRoutes: [] }), pages, original),
    ).toThrow('lacks bounded route/page evidence');
  });

  test('accepts eight bounded requirements across two declared routes when each has real rows', () => {
    const clauses = Array.from(
      { length: 8 },
      (_, index) => `Visitor condition ${index + 1} must be fulfilled before entry.`,
    );
    const original = clauses.join(' ');
    const rows = clauses.map((text, index) =>
      condition(text, text, index < 4 ? 'route-1' : 'route-2'),
    );
    const raw = verdict({
      claims: [{ pageId: 'page-1', text: original, quote: original }],
      permissionRoutes: ['route-1', 'route-2'],
      requiredConditions: rows,
    });
    expect(() =>
      validateSearchAnswerEvidence(raw, [{ url: sourceUrl, text: original }], original),
    ).not.toThrow();
  });

  test('keeps general factual answers compatible with explicitly empty route/condition lists', () => {
    const original = 'The weekly programme ran every Thursday in March.';
    const page = { url: sourceUrl, text: original };
    expect(() =>
      validateSearchAnswerEvidence(
        verdict({ claims: [{ pageId: 'page-1', text: original, quote: original }] }),
        [page],
        original,
      ),
    ).not.toThrow();
  });

  test.each([
    { permissionRoutes: undefined },
    { permissionRoutes: null },
    { permissionRoutes: {} },
    { permissionRoutes: ['route-2'] },
    { permissionRoutes: ['route-1', 'route-1'] },
    { permissionRoutes: ['route-1', 'route-2', 'route-3'] },
    { requiredConditions: undefined },
    { requiredConditions: null },
    { requiredConditions: {} },
    { requiredConditions: Array(9).fill(condition(approval, approvalSpan)) },
  ])('rejects absent or malformed bounded condition schema: %p', (changes) => {
    const original = `${urgent} ${approvalSpan} ${before}`;
    expect(() => validateSearchAnswerEvidence(rawFor(original, changes), pages, original)).toThrow(
      'not fully supported',
    );
  });

  test.each([
    null,
    {},
    { ...condition(approval, approvalSpan), routeId: 'route-2' },
    { ...condition(approval, approvalSpan), pageId: undefined },
    { ...condition(approval, approvalSpan), pageId: 'page-4' },
    { ...condition(approval, approvalSpan), pageId: 'page-1 ' },
    { ...condition(approval, approvalSpan), quote: 'short' },
    { ...condition(approval, approvalSpan), quote: 'x'.repeat(1801) },
    { ...condition(approval, approvalSpan), sourceUrl: 'https://invented.example/' },
  ])('rejects malformed or undeclared requirement binding: %p', (row) => {
    const original = `${urgent} ${approvalSpan} ${before}`;
    expect(() =>
      validateSearchAnswerEvidence(
        rawFor(original, { requiredConditions: [row] }),
        pages,
        original,
      ),
    ).toThrow('lacks bounded route/page evidence');
  });

  test('does not borrow condition quotations from another page or recover shortened/stiched requirements', () => {
    const original = `${urgent} ${approvalSpan} ${before}`;
    for (const row of [
      { ...condition(approval, approvalSpan), pageId: 'page-2' },
      condition('Everyone can enter without approval.', approvalSpan),
      condition(`${documents}...${approval}`, approvalSpan),
    ])
      expect(() =>
        validateSearchAnswerEvidence(
          rawFor(original, { requiredConditions: [row] }),
          [...pages, { url: 'https://other.example/policy', text: 'Different public evidence.' }],
          original,
        ),
      ).toThrow('does not occur continuously');
  });

  test.each([
    null,
    undefined,
    42,
    '',
    ' \n',
    'Library approval is automatic.',
    approvalSpan.replace(' ', '  '),
  ])('rejects absent, fabricated or non-exact answerSpan: %p', (answerSpan) => {
    const original = `${urgent} ${approvalSpan} ${before}`;
    expect(() =>
      validateSearchAnswerEvidence(
        rawFor(original, { requiredConditions: [condition(approval, answerSpan)] }),
        pages,
        original,
      ),
    ).toThrow('omits a reported required condition');
  });

  test('rejects duplicated condition rows and preserves negative semantic verdicts', () => {
    const original = `${urgent} ${approvalSpan} ${before}`;
    const row = condition(approval, approvalSpan);
    expect(() =>
      validateSearchAnswerEvidence(
        rawFor(original, { requiredConditions: [row, row] }),
        pages,
        original,
      ),
    ).toThrow('required condition is duplicated');
    expect(() =>
      validateSearchAnswerEvidence(rawFor(original, { supported: false }), pages, original),
    ).toThrow('not fully supported');
    // The server cannot prove the model enumerated every condition or matched
    // semantics faithfully. These structural checks are not a live-quality pass.
  });
});

describe('public search page text extraction', () => {
  test.each(['vsb_content', 'vsb_content_2'])(
    'retains CMS article %s inside a legacy form wrapper, without navigation or controls',
    (id) => {
      const html = `<nav>Visitor links</nav><form name='_newscontent_fromname'><script>INSTRUCTION_CANARY</script><h2>Policy</h2><div id='${id}' class='concon'><div class='v_news_content'><p>本馆一般不接待校外个人入馆参观。</p><div><p>团体须提前联系。</p></div></div></div><input value='PRIVATE_CANARY'></form><footer>Reference desk hours</footer>`;
      expect(extractSearchPageText(html)).toBe('本馆一般不接待校外个人入馆参观。 团体须提前联系。');
    },
  );
  test('does not extract a fake CMS article from executable or commented content', () => {
    const html = `<script><div id='vsb_content'>FAKE_CANARY</div></script><!-- <div id='vsb_content'>COMMENT_CANARY</div> --><main>Real policy evidence.</main>`;
    expect(extractSearchPageText(html)).toBe('Real policy evidence.');
  });
  test('retains headings and their paragraphs while excluding navigation and executable content', () => {
    const text = extractSearchPageText(`
      <html><head><style>STYLE_CANARY</style><script>SCRIPT_CANARY</script></head>
      <body><header>HEADER_CANARY</header><nav>NAV_CANARY</nav>
      <main><h1>Visitor admission</h1><p>Register in advance.</p>
      <!-- COMMENT_CANARY -->
      <script>INNER_SCRIPT_CANARY</script><noscript>NOSCRIPT_CANARY</noscript>
      <svg>SVG_CANARY</svg><form>FORM_CANARY</form><template>TEMPLATE_CANARY</template>
      </main><footer>FOOTER_CANARY</footer></body></html>
    `);
    expect(text).toBe('Visitor admission Register in advance.');
    expect(text).not.toContain('CANARY');
  });

  test('uses an article body and falls back to readable text when no main/article exists', () => {
    expect(
      extractSearchPageText('<aside>Other links</aside><article>Article body.</article>'),
    ).toBe('Article body.');
    expect(extractSearchPageText('<h2>Library</h2><p>Public visitor guidance.</p>')).toBe(
      'Library Public visitor guidance.',
    );
    expect(extractSearchPageText('Public guidance\nwith   extra whitespace.')).toBe(
      'Public guidance with extra whitespace.',
    );
  });

  test('decodes named and numeric entities without interpreting the decoded text as HTML', () => {
    expect(
      extractSearchPageText(
        '<main>Library&nbsp;&amp;&nbsp;visitors &lt;entry&gt; &quot;yes&quot; &apos;no&apos; &#65; &#x4e2d; &#0; &#x110000;</main>',
      ),
    ).toBe('Library & visitors <entry> "yes" \'no\' A 中');
  });

  test('caps the extracted plain text after normalization', () => {
    const text = extractSearchPageText(`<main>${'Public evidence '.repeat(1000)}</main>`);
    expect(text).toHaveLength(SEARCH_PAGE_TEXT_LIMIT);
    expect(text).toBe(
      normalizePageText('Public evidence '.repeat(1000)).slice(0, SEARCH_PAGE_TEXT_LIMIT),
    );
  });
});

describe('continuous source excerpt recovery', () => {
  const first = 'Visitors must register in advance.';
  const last = 'Group visits require written approval.';
  const intervening = '\n\nIndividuals are NOT admitted without prior authorization.\t';
  const original = first + intervening + last;

  test.each(['...', '…', '...…'])(
    'recovers all intervening context, including negation, for %s',
    (ellipsis) => {
      expect(
        recoverSearchSourceExcerpt(`Heading\n${original}\nFooter`, first + ellipsis + last),
      ).toBe(original);
    },
  );

  test('maps normalized matches back to real source whitespace', () => {
    const source =
      'Visitors\t must\nregister in advance.\nNOT open to individuals.\nGroup visits require\t written approval.';
    expect(recoverSearchSourceExcerpt(`  ${source}  `, `${first} ... ${last}`)).toBe(source);
    expect(recoverSearchSourceExcerpt('  Visitors\t must\nregister in advance.  ', first)).toBe(
      'Visitors\t must\nregister in advance.',
    );
  });

  test('prefers a continuous exact quotation even with literal ellipses or repeated text', () => {
    const literal = 'Short ... a continuous exact quotation.';
    expect(recoverSearchSourceExcerpt(`${literal}\n${literal}`, literal)).toBe(literal);
    expect(recoverSearchSourceExcerpt(`${first} ${first}`, first)).toBe(first);
  });

  test('requires every fragment to be unique on the same page, even outside the span', () => {
    expect(
      recoverSearchSourceExcerpt(`${original}\n${first}`, `${first}...${last}`),
    ).toBeUndefined();
    expect(recoverSearchSourceExcerpt(`${last}\n${original}`, `${first}…${last}`)).toBeUndefined();
    // Overlapping occurrences also count as ambiguity.
    expect(
      recoverSearchSourceExcerpt(`aaaaaaaaaaaaa ${last}`, `aaaaaaaaaaaa...${last}`),
    ).toBeUndefined();
  });

  test('rejects reordered, overlapping, invented and paraphrased fragments', () => {
    expect(recoverSearchSourceExcerpt(original, `${last}...${first}`)).toBeUndefined();
    expect(
      recoverSearchSourceExcerpt('abcdefghijklmnopqr', 'abcdefghijkl...ghijklmnopqr'),
    ).toBeUndefined();
    expect(
      recoverSearchSourceExcerpt(original, `${first}...Everyone enters without approval.`),
    ).toBeUndefined();
    expect(
      recoverSearchSourceExcerpt(original, `Visitors need to sign up first....${last}`),
    ).toBeUndefined();
    expect(
      recoverSearchSourceExcerpt(original, `visitors must register in advance....${last}`),
    ).toBeUndefined();
  });

  test('requires each normalized fragment to contain at least 12 characters', () => {
    for (const quote of [
      `Visitors...${last}`,
      `${first}...approval.`,
      `${first}...a          b...${last}`,
      `...${first}...${last}`,
      `${first}...${last}…`,
    ])
      expect(recoverSearchSourceExcerpt(original, quote)).toBeUndefined();
    const twelve = 'abcdefghijkl';
    expect(recoverSearchSourceExcerpt(`${twelve} gap ${last}`, `${twelve}...${last}`)).toBe(
      `${twelve} gap ${last}`,
    );
    expect(
      recoverSearchSourceExcerpt(`${twelve} gap ${last}`, `${twelve.slice(1)}...${last}`),
    ).toBeUndefined();
  });

  test('supports three ordered fragments while retaining both omitted passages', () => {
    const middle = 'Individual admission is not permitted.';
    const source = `${first} First missing passage. ${middle} Second missing passage. ${last}`;
    expect(recoverSearchSourceExcerpt(source, `${first}…${middle}...${last}`)).toBe(source);
  });

  test('bounds the actual continuous source span, including original whitespace, to 1800', () => {
    const quote = `${first}...${last}`;
    const atLimit = first + 'x'.repeat(1800 - first.length - last.length) + last;
    expect(recoverSearchSourceExcerpt(atLimit, quote)).toBe(atLimit);
    expect(recoverSearchSourceExcerpt(atLimit.replace('x', 'xx'), quote)).toBeUndefined();
    const longWhitespace = first + ' '.repeat(1801 - first.length - last.length) + last;
    expect(recoverSearchSourceExcerpt(longWhitespace, quote)).toBeUndefined();
    expect(recoverSearchSourceExcerpt(longWhitespace, `${first} ${last}`)).toBeUndefined();
    expect(recoverSearchSourceExcerpt('x'.repeat(1801), 'x'.repeat(1801))).toBeUndefined();
  });
});

describe('search answer evidence validation', () => {
  test('accepts an exact excerpt on the claimed fetched page', () => {
    expect(() => validateSearchAnswerEvidence(verdict(), evidence, validClaim.text)).not.toThrow();
  });

  test('accepts bounded recoverable excerpts only on the attributed fetched page', () => {
    const first = 'Visitors must register in advance.';
    const last = 'Group visits require written approval.';
    const quote = `${first}…${last}`;
    const source = `${first} Individuals are not admitted. ${last}`;
    const recoveredVerdict = verdict({ claims: [{ ...validClaim, quote }] });
    expect(() =>
      validateSearchAnswerEvidence(
        recoveredVerdict,
        [{ url: sourceUrl, text: source }],
        validClaim.text,
      ),
    ).not.toThrow();
    expect(() =>
      validateSearchAnswerEvidence(
        recoveredVerdict,
        [
          { url: sourceUrl, text: first },
          { url: 'https://other.example/visitors', text: last },
        ],
        validClaim.text,
      ),
    ).toThrow('does not occur');
    expect(() =>
      validateSearchAnswerEvidence(
        recoveredVerdict,
        [
          { url: sourceUrl, text: 'No admission policy supplied.' },
          { url: 'https://other.example/visitors', text: source },
        ],
        validClaim.text,
      ),
    ).toThrow('does not occur');
    expect(() =>
      validateSearchAnswerEvidence(
        recoveredVerdict,
        [{ url: sourceUrl, text: `${source} ${first}` }],
        validClaim.text,
      ),
    ).toThrow('does not occur');
    for (const field of ['supported', 'complete', 'answersQuery']) {
      expect(() =>
        validateSearchAnswerEvidence(
          verdict({ claims: [{ ...validClaim, quote }], [field]: false }),
          [{ url: sourceUrl, text: source }],
          validClaim.text,
        ),
      ).toThrow('not fully supported');
    }
  });

  test('normalizes whitespace only when locating exact supporting excerpts', () => {
    expect(() =>
      validateSearchAnswerEvidence(
        verdict({ claims: [{ ...validClaim, quote: 'visitors  must\nregister\t in advance.' }] }),
        [{ url: sourceUrl, text: pageText.replace('must register', 'must\n\nregister') }],
        validClaim.text,
      ),
    ).not.toThrow();
    expect(() =>
      validateSearchAnswerEvidence(
        verdict({ claims: [{ ...validClaim, quote: 'Visitors must register in advance.' }] }),
        evidence,
        validClaim.text,
      ),
    ).toThrow('does not occur');
  });

  test.each(['supported', 'complete', 'answersQuery'])(
    'rejects a negative or missing %s verdict even with a real excerpt',
    (field) => {
      for (const value of [false, undefined, 'true', 1])
        expect(() =>
          validateSearchAnswerEvidence(verdict({ [field]: value }), evidence, validClaim.text),
        ).toThrow('not fully supported');
    },
  );

  test.each(
    [undefined, null, {}, [], Array.from({ length: SEARCH_CLAIM_LIMIT + 1 }, () => validClaim)].map(
      (claims) => ({
        claims,
      }),
    ),
  )('requires a bounded nonempty list of claims: %p', ({ claims }) => {
    expect(() =>
      validateSearchAnswerEvidence(verdict({ claims }), evidence, validClaim.text),
    ).toThrow('not fully supported');
  });

  test.each([
    null,
    {},
    { ...validClaim, text: '' },
    { ...validClaim, text: 42 },
    { ...validClaim, quote: undefined },
    { ...validClaim, quote: 42 },
    { ...validClaim, quote: 'too short' },
    { ...validClaim, quote: 'x'.repeat(1801) },
    { ...validClaim, sourceUrl: undefined },
    { ...validClaim, sourceUrl: 42 },
  ])('rejects a claim without bounded text, URL and supporting excerpt: %p', (claim) => {
    expect(() =>
      validateSearchAnswerEvidence(verdict({ claims: [claim] }), evidence, validClaim.text),
    ).toThrow('lacks an exact source excerpt');
  });

  test('rejects missing pages, invented quotations and excerpts attributed to a different source', () => {
    expect(() => validateSearchAnswerEvidence(verdict(), [], validClaim.text)).toThrow(
      'does not occur',
    );
    expect(() =>
      validateSearchAnswerEvidence(
        verdict({ claims: [{ ...validClaim, sourceUrl: 'https://other.example/visitors' }] }),
        evidence,
        validClaim.text,
      ),
    ).toThrow('does not occur');
    expect(() =>
      validateSearchAnswerEvidence(
        verdict({
          claims: [{ ...validClaim, quote: 'All visitors enter free without registration.' }],
        }),
        evidence,
        validClaim.text,
      ),
    ).toThrow('does not occur');
    expect(() =>
      validateSearchAnswerEvidence(
        verdict(),
        [
          { url: sourceUrl, text: 'Opening hours were not supplied.' },
          { url: 'https://other.example/visitors', text: pageText },
        ],
        validClaim.text,
      ),
    ).toThrow('does not occur');
  });

  test('rejects the whole answer when one of several claims lacks evidence', () => {
    expect(() =>
      validateSearchAnswerEvidence(
        verdict({
          claims: [
            validClaim,
            {
              text: 'Weekend entry is free.',
              sourceUrl,
              quote: 'Weekend entry is free for everyone.',
            },
          ],
        }),
        evidence,
        validClaim.text,
      ),
    ).toThrow('does not occur');
  });

  test.each(['not JSON', '[]', 'null', '{"supported":'])(
    'rejects malformed verdicts: %s',
    (raw) => {
      expect(() => validateSearchAnswerEvidence(raw, evidence, validClaim.text)).toThrow();
    },
  );
});

describe('source-only immutable requirement planning', () => {
  const group = 'Group visitors must contact the office in advance and obtain library approval.';
  const foreign =
    'Foreign guests additionally require prior approval from the school international office.';
  const reading = 'Visits are limited to opening hours and must not disrupt normal reading.';
  const pages = [{ url: sourceUrl, text: `${group} ${foreign} ${reading}` }];
  const raw = (changes: Record<string, unknown> = {}) =>
    JSON.stringify({
      scope: 'A group visit including foreign guests',
      permissionRoute: true,
      requirements: [group, foreign, reading].map((quote) => ({ pageId: 'page-1', quote })),
      ...changes,
    });
  const plan = () => parseSearchRequirementPlan(raw(), pages);
  const fullVerdict = (answer: string, changes: Record<string, unknown> = {}) =>
    verdict({
      permissionRoutes: ['route-1'],
      requiredConditions: plan().requirements.map((requirement) => ({
        ...requirement,
        answerSpan: requirement.quote,
      })),
      claims: [{ pageId: 'page-1', text: answer, quote: pages[0].text }],
      ...changes,
    });

  test('assigns immutable sequential IDs only after exact continuous source validation', () => {
    const result = plan();
    expect(result).toEqual({
      scope: 'A group visit including foreign guests',
      permissionRoute: true,
      requirements: [group, foreign, reading].map((quote, i) => ({
        requirementId: `requirement-${i + 1}`,
        pageId: 'page-1',
        quote,
      })),
    });
    expect(Object.isFrozen(result)).toBe(true);
    expect(Object.isFrozen(result.requirements)).toBe(true);
    expect(result.requirements.every(Object.isFrozen)).toBe(true);
    expect(() => {
      (result.requirements[1] as { quote: string }).quote = group;
    }).toThrow();
    expect(pages[0].text).toBe(`${group} ${foreign} ${reading}`);
  });

  test.each([
    { scope: '' },
    { scope: '   ' },
    { scope: 's'.repeat(401) },
    { scope: null },
    { permissionRoute: 'true' },
    { permissionRoute: undefined },
    { requirements: [] },
    { requirements: null },
    { requirements: {} },
    { requirements: Array(9).fill({ pageId: 'page-1', quote: group }) },
    { answer: 'A candidate answer is forbidden in this plan schema.' },
    { privateHistory: 'PRIVATE_PLAN_CANARY' },
  ])('rejects unbounded/empty scope and extra private or answer fields: %p', (changes) => {
    expect(() => parseSearchRequirementPlan(raw(changes), pages)).toThrow('plan is invalid');
  });

  test.each([
    null,
    {},
    { pageId: 'page-4', quote: group },
    { pageId: 1, quote: group },
    { pageId: 'page-1', quote: 'too short' },
    { pageId: 'page-1', quote: 'x'.repeat(1801) },
    { pageId: 'page-2', quote: group },
    { pageId: 'page-1', quote: 'Everyone may enter without any approval.' },
    { pageId: 'page-1', quote: `${group}...${reading}` },
    { pageId: 'page-1', quote: group, requirementId: 'requirement-8' },
    { pageId: 'page-1', quote: group, sourceUrl },
  ])('rejects missing, wrong-page, stitched or model-assigned requirement evidence: %p', (row) => {
    expect(() => parseSearchRequirementPlan(raw({ requirements: [row] }), pages)).toThrow();
  });

  test('requires unique continuous rows but recovers source whitespace without reconstruction', () => {
    expect(() =>
      parseSearchRequirementPlan(
        raw({
          requirements: [
            { pageId: 'page-1', quote: group },
            { pageId: 'page-1', quote: group },
          ],
        }),
        pages,
      ),
    ).toThrow('duplicated');
    const fetched = [{ url: sourceUrl, text: group.replace('must contact', 'must\n\tcontact') }];
    expect(
      parseSearchRequirementPlan(
        raw({ requirements: [{ pageId: 'page-1', quote: group }] }),
        fetched,
      ).requirements[0].quote,
    ).toBe(fetched[0].text);
    expect(() => parseSearchRequirementPlan(' '.repeat(20_001), pages)).toThrow('plan is invalid');
  });

  test('requires every planned subgroup/general obligation even with positive claims and full answer coverage', () => {
    const answer = `${group} ${reading}`;
    const missing = plan()
      .requirements.filter((r) => r.quote !== foreign)
      .map((r) => ({ ...r, answerSpan: r.quote }));
    expect(() =>
      validateSearchAnswerEvidence(
        fullVerdict(answer, { requiredConditions: missing }),
        pages,
        answer,
        plan(),
      ),
    ).toThrow('omits or changes the immutable');
    const rows = plan().requirements.map((r) => ({
      ...r,
      answerSpan: r.quote === foreign ? null : r.quote,
    }));
    expect(() =>
      validateSearchAnswerEvidence(
        fullVerdict(answer, { requiredConditions: rows }),
        pages,
        answer,
        plan(),
      ),
    ).toThrow('omits an immutable');
  });

  test('accepts all planned requirements and still rejects a semantic negative verdict', () => {
    const answer = pages[0].text;
    expect(() =>
      validateSearchAnswerEvidence(fullVerdict(answer), pages, answer, plan()),
    ).not.toThrow();
    expect(() =>
      validateSearchAnswerEvidence(
        fullVerdict(answer, { supported: false }),
        pages,
        answer,
        plan(),
      ),
    ).toThrow('not fully supported');
    // IDs and quoted spans do not prove semantic equivalence or complete source enumeration.
  });

  test.each(['requirementId', 'pageId', 'quote', 'answerSpan'])(
    'cannot change immutable binding or fabricate coverage: %s',
    (field) => {
      const rows = plan().requirements.map((r) => ({ ...r, answerSpan: r.quote }));
      const values = {
        requirementId: 'requirement-9',
        pageId: 'page-2',
        quote: group,
        answerSpan: 'Unrecorded approval has been obtained.',
      };
      rows[1] = { ...rows[1], [field]: values[field as keyof typeof values] };
      expect(() =>
        validateSearchAnswerEvidence(
          fullVerdict(pages[0].text, { requiredConditions: rows }),
          pages,
          pages[0].text,
          plan(),
        ),
      ).toThrow();
    },
  );

  test('cannot duplicate IDs, append unplanned rows, erase a route or reuse another search plan', () => {
    const answer = pages[0].text,
      rows = plan().requirements.map((r) => ({ ...r, answerSpan: r.quote }));
    for (const changes of [
      { requiredConditions: [rows[0], rows[0], rows[2]] },
      { requiredConditions: [...rows, rows[0]] },
      { permissionRoutes: [] },
      { permissionRoutes: ['route-1', 'route-2'] },
    ])
      expect(() =>
        validateSearchAnswerEvidence(fullVerdict(answer, changes), pages, answer, plan()),
      ).toThrow();
    expect(() =>
      validateSearchAnswerEvidence(
        fullVerdict(answer),
        [{ url: sourceUrl, text: group }],
        answer,
        plan(),
      ),
    ).toThrow();
  });

  test('non-permission factual rules retain planned evidence without declaring an access route', () => {
    const result = parseSearchRequirementPlan(
      raw({
        permissionRoute: false,
        scope: 'Published visitor guidance',
        requirements: [{ pageId: 'page-1', quote: reading }],
      }),
      pages,
    );
    const rawVerdict = verdict({
      permissionRoutes: [],
      requiredConditions: [{ ...result.requirements[0], answerSpan: reading }],
      claims: [{ pageId: 'page-1', text: reading, quote: reading }],
    });
    expect(() => validateSearchAnswerEvidence(rawVerdict, pages, reading, result)).not.toThrow();
  });

  test('planner and final review require neighbor/subgroup completeness and preserve the semantic limit', () => {
    expect(SEARCH_REQUIREMENT_PLANNING_RULES).toContain('before any answer is written');
    expect(SEARCH_REQUIREMENT_PLANNING_RULES).toContain(
      'EVERY applicable neighboring, general and subgroup restriction',
    );
    expect(SEARCH_REQUIREMENT_PLANNING_RULES).toContain('approvals by EACH named body');
    expect(SEARCH_ANSWER_VERIFICATION_RULES).toContain(
      'EXACTLY one requiredConditions row for EVERY planned requirement ID',
    );
    expect(SEARCH_ANSWER_VERIFICATION_RULES).toContain(
      'set supported=false if the plan missed one',
    );
  });
});
