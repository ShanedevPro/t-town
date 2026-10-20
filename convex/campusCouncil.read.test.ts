import { seedAdmission } from '../tests/helpers/admission';
import { jest } from '@jest/globals';
import { makeFunctionReference } from 'convex/server';
import { convexTest } from 'convex-test';
import schema from './schema';
const modules = {
  './_generated/server.js': () => import('./_generated/server.js'),
  './campus.ts': () => import('./campus'),
};
const latest = makeFunctionReference<'query'>('campus:getLatestDailyCouncil');
const before = process.env.TTOWN_ENV;
beforeEach(() => {
  process.env.TTOWN_ENV = 'development';
});
afterEach(() => {
  jest.useRealTimers();
  if (before === undefined) delete process.env.TTOWN_ENV;
  else process.env.TTOWN_ENV = before;
});
const reader = (t: ReturnType<typeof convexTest>) =>
  t.withIdentity({
    tokenIdentifier: 'https://clerk.test|council-reader',
    subject: 'council-reader',
    email: 'reader@mails.tsinghua.edu.cn',
    emailVerified: true,
  });

test.each(['2026-09-08T11:59:00Z', '2026-09-08T12:01:00Z', '2026-09-08T16:01:00Z'])(
  'clock %s cannot invent a council or relabel yesterday',
  async (now) => {
    jest.useFakeTimers({ now: new Date(now) });
    const t = convexTest(schema, modules),
      student = reader(t);
    await t.run(ctx => seedAdmission(ctx.db, 'https://clerk.test|council-reader', 'reader@mails.tsinghua.edu.cn'));
    expect(await student.query(latest, {})).toBeNull();
    await t.run((ctx) =>
      ctx.db.insert('dailyCouncils', {
        universityId: 'thu_town',
        dateKey: '2026-09-07',
        status: 'completed',
        issueIds: [],
        createdAt: Date.parse('2026-09-07T12:00:00Z'),
        completedAt: Date.parse('2026-09-07T12:01:00Z'),
      }),
    );
    const result = await student.query(latest, {});
    expect(result).toBeNull();
    expect(await t.run((ctx) => ctx.db.query('dailyCouncils').collect())).toHaveLength(1);
  },
);
test.each([
  ['draft', '尚未开始'],
  ['assembling', '正在处理'],
  ['completed', '已完成'],
  ['failed', '运行失败'],
] as const)(
  'the panel receives the stored %s state, including an empty agenda',
  async (status, _label) => {
    const t = convexTest(schema, modules),
      student = reader(t);
    await t.run(ctx => seedAdmission(ctx.db, 'https://clerk.test|council-reader', 'reader@mails.tsinghua.edu.cn'));
    await t.run((ctx) =>
      ctx.db.insert('dailyCouncils', {
        universityId: 'thu_town',
        dateKey: '2026-09-08',
        status,
        issueIds: [],
        createdAt: 1,
      }),
    );
    const result = await student.query(latest, {});
    expect(result).toBeNull();
  },
);
