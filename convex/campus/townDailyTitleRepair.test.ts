import { prepareTownPaper } from './townDailyTitleRepair';
const source = JSON.stringify({ events: { minor: [] } });
const paper = (title: unknown = '福尔摩斯追问　嘉豪画草图') => ({
  title,
  headline: { title: '普通新闻标题', paragraphs: ['三人坐了一会儿，没有约定合作。'] },
  briefs: [],
});

test.each(['福尔摩斯追问　嘉豪画草图', '小镇今天很安静', 'AI 原型讨论'])(
  'ordinary and unequal-length titles remain publishable: %s',
  async (title) => {
    const input = paper(title);
    const out = JSON.parse(await prepareTownPaper(JSON.stringify(input), source));
    expect(out.title).toBe(title.replace(/\s+/gu, '　'));
    expect(out.headline.title).toBe(out.title);
    expect(out.headline.paragraphs).toEqual(input.headline.paragraphs);
  },
);

test.each(['', 'x'.repeat(101), '密码是123456789', null])(
  'missing, oversized or unsafe titles remain rejected: %j',
  async (title) => {
    await expect(prepareTownPaper(JSON.stringify(paper(title)), source)).rejects.toThrow();
  },
);

test('normalization does not bypass malformed article content', async () => {
  const input = paper();
  input.headline.paragraphs = [];
  await expect(prepareTownPaper(JSON.stringify(input), source)).rejects.toThrow('TOWN_DAILY_ARRAY');
});
