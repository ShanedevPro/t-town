import {
  buildTownDailyFactualLedger,
  assertTownDailyFactualChecks,
  type TownDailyFactualLedger,
  TOWN_DAILY_FACTUAL_CHECK_LIMIT,
} from './townDailyFactualChecks';
import { assertTownDailyFactualReview } from './townDailyFactualReview';

const pair = (zh: string, en: string) => ({ zh, en });
const sources = [
  {
    channel: 'forumPost' as const,
    nickname: '树影读者',
    actor: 'student' as const,
    text: '我有阅读散步的想法，尚未组织或确定时间。',
  },
  {
    channel: 'privateMessage' as const,
    nickname: '树影读者',
    residentKey: 'resident:xuyan',
    actor: 'student' as const,
    text: '我希望拍摄图书馆侧边的树荫，还没拍过，低角度是否合适？',
  },
];
function records(
  messageZh = '树影读者在论坛说想拍图书馆旁的树影。',
  messageEn = '树影读者 said on the forum they wanted to photograph shadows by the library.',
) {
  return {
    story: {
      main: {
        title: '草图待收',
        text: '嘉豪还没找到饭卡，打算继续找。',
        residents: ['resident:jiahao'],
      },
      minor: [],
      commitments: [],
    },
    messages: [{ residentKey: 'resident:jiahao', text: '我得先把草图塞进兜里再出门。' }],
    content: {
      title: pair('嘉豪打算寻饭卡', 'Jiahao plans to look for his meal card'),
      headline: {
        title: pair('嘉豪打算寻饭卡', 'Jiahao plans to look for his meal card'),
        paragraphs: {
          zh: ['嘉豪打算继续找饭卡。'],
          en: ['Jiahao plans to continue looking for his meal card.'],
        },
      },
      briefs: [] as {
        title: { zh: string; en: string };
        paragraphs: { zh: string[]; en: string[] };
      }[],
      messages: [{ residentKey: 'resident:xuyan', text: pair(messageZh, messageEn) }],
    },
  };
}
const rowsFor = (
  ledger: TownDailyFactualLedger,
  evidenceId: string,
  quote: string,
  state: string,
) =>
  ledger.checks.map(({ checkId, kind }) =>
    kind === 'heading'
      ? { checkId, evidenceId: 'story-1', quote: '嘉豪还没找到饭卡', state: 'uncertain' }
      : { checkId, evidenceId, quote, state },
  );

test('the source22 public/private anecdote has stable server IDs and frozen bindings', () => {
  const ledger = buildTownDailyFactualLedger(records(), sources);
  expect(ledger.checks.filter((check) => check.kind === 'source_channel')).toHaveLength(2);
  expect(
    ledger.checks
      .filter((check) => check.kind === 'source_channel')
      .map((check) => [check.checkId, check.claimedChannel, check.nickname]),
  ).toEqual([
    ['check-1', 'forum', '树影读者'],
    ['check-2', 'forum', '树影读者'],
  ]);
  expect(ledger.evidence[1]).toMatchObject({
    evidenceId: 'source-2',
    channel: 'privateMessage',
    residentKey: 'resident:xuyan',
  });
  expect(Object.isFrozen(ledger)).toBe(true);
  expect(Object.isFrozen(ledger.checks[0])).toBe(true);
  expect(buildTownDailyFactualLedger(records(), sources)).toEqual(ledger);
});

test('a positive global verdict cannot bind a Forum claim to exact private text', () => {
  const ledger = buildTownDailyFactualLedger(records(), sources);
  const checks = rowsFor(ledger, 'source-2', '我希望拍摄图书馆侧边的树荫', 'forum');
  expect(() =>
    assertTownDailyFactualReview({ supported: true, issues: [], checks }, ledger),
  ).toThrow('TOWN_DAILY_FACTUAL_REVIEW_REJECTED');
});

test('a corrected private attribution accepts its actual owner and exact evidence', () => {
  const ledger = buildTownDailyFactualLedger(
    records(
      '树影读者在私聊问我低角度拍树影的问题。',
      '树影读者 asked me about low-angle shadow photography in a private conversation.',
    ),
    sources,
  );
  expect(() =>
    assertTownDailyFactualReview(
      {
        supported: true,
        issues: [],
        checks: rowsFor(ledger, 'source-2', '我希望拍摄图书馆侧边的树荫', 'private'),
      },
      ledger,
    ),
  ).not.toThrow();
  const wrongOwner = buildTownDailyFactualLedger(
    records(
      '树影读者在私聊问我低角度拍树影的问题。',
      '树影读者 asked me about low-angle shadow photography in a private conversation.',
    ),
    [{ ...sources[1], residentKey: 'resident:linxing' }],
  );
  expect(() =>
    assertTownDailyFactualChecks(
      rowsFor(wrongOwner, 'source-1', '我希望拍摄图书馆侧边的树荫', 'private'),
      wrongOwner,
    ),
  ).toThrow('TOWN_DAILY_FACTUAL_REVIEW_REJECTED');
});

test('saved story cannot convert a private source into a Forum source', () => {
  const input = records('小许回忆自己的构图草稿。', 'Xuyan remembers his sketch.');
  input.story.main.text = '树影读者在论坛说想拍图书馆旁的树影。';
  const ledger = buildTownDailyFactualLedger(input, sources);
  expect(ledger.checks[0].field).toBe('story.main.text');
  expect(() =>
    assertTownDailyFactualChecks(
      rowsFor(ledger, 'source-2', '我希望拍摄图书馆侧边的树荫', 'private'),
      ledger,
    ),
  ).toThrow('TOWN_DAILY_FACTUAL_REVIEW_REJECTED');
});

test('saved NPC preparation prose remains advisory without creating player evidence', () => {
  const input = records('嘉豪准备继续找。', 'Jiahao plans to keep looking.');
  input.content.headline.paragraphs.zh = ['嘉豪遂将草图收好再出门。'];
  const ledger = buildTownDailyFactualLedger(input, []);
  expect(ledger.checks).toEqual([]);
  expect(() =>
    assertTownDailyFactualReview({ supported: true, issues: [], checks: [] }, ledger),
  ).not.toThrow();
});

test('planned editorial wording and new fictional Night Chat actions need no extra completion check', () => {
  const input = records('我把自己的草图收起来了。', 'I put my own sketch away.');
  expect(
    buildTownDailyFactualLedger(input, []).checks.filter(
      (check) => check.kind === 'completed_action',
    ),
  ).toEqual([]);
  expect(() =>
    assertTownDailyFactualReview(
      {
        supported: true,
        issues: [],
        checks: rowsFor(
          buildTownDailyFactualLedger(input, []),
          'story-1',
          '嘉豪还没找到饭卡',
          'uncertain',
        ),
      },
      buildTownDailyFactualLedger(input, []),
    ),
  ).not.toThrow();
});

test.each([
  'missing',
  'unknown-check',
  'unknown-evidence',
  'duplicate',
  'fabricated-quote',
  'extra-key',
  'too-long',
  'bad-state',
])('proof contract rejects %s without exposing evidence', (mode) => {
  const ledger = buildTownDailyFactualLedger(records(), sources);
  const rows = rowsFor(ledger, 'source-1', '我有阅读散步的想法', 'forum');
  if (mode === 'missing') rows.pop();
  if (mode === 'unknown-check') rows[0].checkId = 'check-9';
  if (mode === 'unknown-evidence') rows[0].evidenceId = 'source-99';
  if (mode === 'duplicate') rows[1].checkId = rows[0].checkId;
  if (mode === 'fabricated-quote') rows[0].quote = 'PRIVATE_FABRICATED_QUOTE_CANARY';
  if (mode === 'extra-key') Object.assign(rows[0], { secret: 'PRIVATE_SECRET_CANARY' });
  if (mode === 'too-long') rows[0].quote = '中'.repeat(351);
  if (mode === 'bad-state') rows[0].state = 'probably';
  expect(() => assertTownDailyFactualChecks(rows, ledger)).toThrow(
    /^TOWN_DAILY_FACTUAL_REVIEW_INVALID$/,
  );
});

test('twelve player-source bindings fit; a thirteenth fails without dropping a claim', () => {
  const input = records(
    '树影读者在论坛提出阅读散步。',
    '树影读者 posted a reading-walk idea on the forum.',
  );
  input.content.messages = Array.from({ length: 5 }, () => input.content.messages[0]);
  input.story.main.text = '树影读者在论坛提出阅读散步。';
  input.content.headline.paragraphs.zh = ['树影读者在论坛提出阅读散步。'];
  const ledger = buildTownDailyFactualLedger(input, sources);
  expect(ledger.checks).toHaveLength(TOWN_DAILY_FACTUAL_CHECK_LIMIT);
  expect(ledger.checks.every((check) => check.kind === 'source_channel')).toBe(true);
  input.content.headline.paragraphs.en = ['树影读者 posted a reading-walk idea on the forum.'];
  expect(() => buildTownDailyFactualLedger(input, sources)).toThrow(
    'TOWN_DAILY_FACTUAL_REVIEW_REJECTED',
  );
});

test('malformed evidence rows remain invalid even when the global verdict is negative', () => {
  const ledger = buildTownDailyFactualLedger(records(), sources);
  for (const checks of [
    null,
    'none',
    [{}],
    [{ checkId: 'check-1', evidenceId: 'source-1', quote: '', state: 'forum' }],
  ])
    expect(() =>
      assertTownDailyFactualReview({ supported: false, issues: [], checks }, ledger),
    ).toThrow('TOWN_DAILY_FACTUAL_REVIEW_INVALID');
  expect(() =>
    assertTownDailyFactualReview({ supported: false, issues: [], checks: [] }, ledger),
  ).toThrow('TOWN_DAILY_FACTUAL_REVIEW_REJECTED');
});

test('punctuation inside a game nickname cannot split away its channel assertion', () => {
  const input = records(
    'Dr. Reader在论坛提出阅读散步。',
    'Dr. Reader posted a reading-walk idea on the forum.',
  );
  const ledger = buildTownDailyFactualLedger(input, [{ ...sources[0], nickname: 'Dr. Reader' }]);
  const channels = ledger.checks.filter((check) => check.kind === 'source_channel');
  expect(channels).toHaveLength(2);
  expect(channels.every((check) => check.nickname === 'Dr. Reader')).toBe(true);
});

function headingRecords(title = '嘉豪熬夜补日志　福尔摩斯催原档') {
  const input = records('居民继续讨论记录。', 'Residents continue discussing the record.');
  input.story.main.text = '福尔摩斯追问原始记录，嘉豪说今晚要把缺失内容补上。';
  input.messages[0].text = '我今晚就把那三次换队的餐盘内容补上，明早带着完整数据去找你。';
  input.content.title = pair(title, 'A faithful translated heading');
  input.content.headline.title = input.content.title;
  Object.assign(input.content, {
    briefs: [
      {
        title: pair('日志待补齐', 'Log awaiting completion'),
        paragraphs: { zh: ['草图尚待整理。'], en: ['The sketch awaits organization.'] },
      },
    ],
  });
  return input;
}
test('NPC chapter and brief headings do not require source-proof rows', () => {
  const ledger = buildTownDailyFactualLedger(headingRecords(), []);
  expect(ledger.checks).toEqual([]);
  expect(() =>
    assertTownDailyFactualReview({ supported: true, issues: [], checks: [] }, ledger),
  ).not.toThrow();
});

test('the evidence-row schema retains the twelve-player-row boundary', () => {
  const input = records(
    '树影读者在论坛提出阅读散步。',
    '树影读者 posted a reading-walk idea on the forum.',
  );
  input.content.messages = Array.from({ length: 6 }, () => input.content.messages[0]);
  const ledger = buildTownDailyFactualLedger(input, sources);
  const rows = rowsFor(ledger, 'source-1', '我有阅读散步的想法', 'forum');
  expect(rows).toHaveLength(12);
  expect(() =>
    assertTownDailyFactualReview({ supported: true, issues: [], checks: rows }, ledger),
  ).not.toThrow();
  expect(() =>
    assertTownDailyFactualReview(
      { supported: false, issues: [], checks: [...rows, rows[0]] },
      ledger,
    ),
  ).toThrow('TOWN_DAILY_FACTUAL_REVIEW_INVALID');
});
