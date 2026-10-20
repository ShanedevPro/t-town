import { convexTest } from 'convex-test';
import schema from './schema';
import { api, internal } from './_generated/api';
import { legacyReviewedDomainSeed } from './schoolRegistry/seed_v1';
import { researchImportVersion } from './schoolRegistry/reviewedImport';
const modules = {
  './_generated/server.js': () => import('./_generated/server.js'),
  './schoolRegistry.ts': () => import('./schoolRegistry'),
};
const savedEnv = { ...process.env };
beforeEach(() => {
  process.env.TTOWN_ENV = 'development';
  process.env.TTOWN_ADMIN_EMAILS = 'admin@operator.test';
});
afterAll(() => {
  process.env = savedEnv;
});
async function legacy() {
  const t = convexTest(schema, modules);
  await t.mutation(internal.schoolRegistry.importReviewedRegistry, {});
  await t.run(async (ctx) => {
    for (const row of await ctx.db.query('schoolEmailDomains').collect())
      await ctx.db.delete(row._id);
    for (const seed of legacyReviewedDomainSeed)
      await ctx.db.insert('schoolEmailDomains', {
        ...seed,
        associationStatus: seed.associationStatus as 'direct' | 'ambiguous',
        status: seed.status as 'pending' | 'approved',
        revision: 1,
        updatedAt: 1,
      });
  });
  return t;
}
type Test = Awaited<ReturnType<typeof legacy>>;
const scan = (t: Test) =>
  t.mutation(internal.schoolRegistry.importReviewedRegistry, {
    dryRun: true,
    applyReviewedUpdates: true,
  });
const domain = (t: Test, name: string) =>
  t.run((ctx) =>
    ctx.db
      .query('schoolEmailDomains')
      .withIndex('byDomain', (q) => q.eq('domain', name))
      .unique(),
  );
async function apply(t: Test, dryRun: Awaited<ReturnType<typeof scan>>) {
  return t.mutation(internal.schoolRegistry.importReviewedRegistry, {
    applyReviewedUpdates: true,
    expectedRevisions: dryRun.changes.map((c) => ({
      domain: c.domain,
      revision: c.expectedRevision,
    })),
  });
}
test('dry-run is read-only; reviewed update preserves IDs/evidence/admissions and reruns without duplicates or new audits', async () => {
  const t = await legacy();
  const before = (await domain(t, 'mail.tsinghua.edu.cn'))!;
  await t.run((ctx) =>
    ctx.db.insert('accountAdmissions', {
      tokenIdentifier: 'legacy-account',
      townId: 'ttown',
      verifiedEmail: 'old@mail.tsinghua.edu.cn',
      verifiedEmailDomain: 'mail.tsinghua.edu.cn',
      homeUniversityId: 'thu_town',
      approvedDomainRevision: 1,
      admittedAt: 1,
      status: 'active',
      source: 'registration',
      updatedAt: 1,
    }),
  );
  const admissions = await t.run((ctx) => ctx.db.query('accountAdmissions').collect());
  const auditBefore = await t.run((ctx) => ctx.db.query('schoolRegistryAudit').collect());
  const dry = await scan(t);
  expect(dry).toMatchObject({
    schools: 35,
    domains: 91,
    approved: 40,
    pending: 51,
    domainsInserted: 7,
    domainsUpdated: 84,
    conflicts: [],
  });
  expect(await t.run((ctx) => ctx.db.query('schoolEmailDomains').collect())).toHaveLength(84);
  expect(await t.run((ctx) => ctx.db.query('schoolRegistryAudit').collect())).toEqual(auditBefore);
  await apply(t, dry);
  const after = (await domain(t, before.domain))!;
  expect(after).toMatchObject({
    _id: before._id,
    revision: 2,
    status: 'approved',
    lastResearchImport: researchImportVersion,
  });
  for (const evidence of before.evidence) expect(after.evidence).toContainEqual(evidence);
  expect(after.evidence.some((e) => e.sourceId && e.inspectionStatus && e.researchPass)).toBe(true);
  expect(await t.run((ctx) => ctx.db.query('accountAdmissions').collect())).toEqual(admissions);
  expect(await domain(t, 'bupt.edu.cn')).toMatchObject({
    audience: ['unknown'],
    evidenceStrength: 'official_portal',
    status: 'approved',
  });
  const auditAfter = await t.run((ctx) => ctx.db.query('schoolRegistryAudit').collect());
  expect(auditAfter.length - auditBefore.length).toBe(91);
  expect(
    auditAfter.some(
      (r) => r.entityKey === 'domain:bnu.edu.cn' && r.before && r.reason.startsWith('Approve'),
    ),
  ).toBe(true);
  expect(await apply(t, await scan(t))).toMatchObject({
    domainsInserted: 0,
    domainsUpdated: 0,
    approved: 40,
  });
  expect(await t.run((ctx) => ctx.db.query('schoolRegistryAudit').collect())).toEqual(auditAfter);
  expect(await t.run((ctx) => ctx.db.query('schoolEmailDomains').collect())).toHaveLength(91);
});
test('missing/stale revision checks fail atomically and never overwrite newer administrator decisions', async () => {
  const t = await legacy();
  await expect(
    t.mutation(internal.schoolRegistry.importReviewedRegistry, { applyReviewedUpdates: true }),
  ).rejects.toThrow('REVISION_CONFLICT');
  const dry = await scan(t);
  const bnu = (await domain(t, 'bnu.edu.cn'))!;
  await t.run((ctx) =>
    ctx.db.patch(bnu._id, { revision: 2, notes: 'Administrator review still pending.' }),
  );
  expect((await scan(t)).preservedDecisions).toContain(bnu.domain);
  await expect(apply(t, dry)).rejects.toThrow('REVISION_CONFLICT');
  expect(await domain(t, 'mail.bnu.edu.cn')).toBeNull();
  expect(await domain(t, bnu.domain)).toMatchObject({
    revision: 2,
    notes: 'Administrator review still pending.',
    status: 'pending',
  });
  await apply(t, await scan(t));
  expect(await domain(t, bnu.domain)).toMatchObject({
    revision: 3,
    notes: 'Administrator review still pending.',
    status: 'pending',
  });
});
test('startup remains insert-only; post-import suspension and manual changes survive reruns', async () => {
  const t = await legacy();
  await t.mutation(internal.schoolRegistry.importReviewedRegistry, {});
  expect(await domain(t, 'bnu.edu.cn')).toMatchObject({ revision: 1, status: 'pending' });
  await apply(t, await scan(t));
  const row = (await domain(t, 'bnu.edu.cn'))!;
  await t.run((ctx) =>
    ctx.db.patch(row._id, {
      revision: row.revision + 1,
      status: 'suspended',
      notes: 'Manual suspension after review.',
    }),
  );
  expect(await apply(t, await scan(t))).toMatchObject({
    domainsUpdated: 0,
    approved: 39,
    suspended: 1,
  });
  expect(await domain(t, row.domain)).toMatchObject({
    status: 'suspended',
    notes: 'Manual suspension after review.',
  });
});
test('a changed school association is reported and blocks the whole update', async () => {
  const t = await legacy();
  const row = (await domain(t, 'bnu.edu.cn'))!;
  await t.run((ctx) => ctx.db.patch(row._id, { schoolId: 'muc', revision: 2 }));
  const auditBefore = await t.run((ctx) => ctx.db.query('schoolRegistryAudit').collect());
  const dry = await scan(t);
  expect(dry.conflicts).toEqual([
    {
      domain: row.domain,
      reason: 'School mapping differs from the review; evidence cannot be assigned automatically.',
    },
  ]);
  await expect(apply(t, dry)).rejects.toThrow('REVIEW_CONFLICT');
  expect(await domain(t, 'mail.bnu.edu.cn')).toBeNull();
  expect(await domain(t, row.domain)).toMatchObject({
    schoolId: 'muc',
    revision: 2,
    status: 'pending',
  });
  expect(await t.run((ctx) => ctx.db.query('schoolRegistryAudit').collect())).toEqual(auditBefore);
});
test.each([
  ['mail.bnu.edu.cn', 'bnu'],
  ['bnu.edu.cn', 'bnu'],
  ['muc.edu.cn', 'muc'],
  ['cufe.edu.cn', 'cufe'],
  ['email.cufe.edu.cn', 'cufe'],
  ['student.cumtb.edu.cn', 'cumtb'],
  ['buct.edu.cn', 'buct'],
])('new approval %s is immediately recognized only for %s', async (suffix, schoolId) => {
  const t = await legacy();
  await apply(t, await scan(t));
  expect(
    await t.query(api.schoolRegistry.checkEmail, { email: `reviewer@${suffix}`, schoolId }),
  ).toMatchObject({ eligible: true });
  expect(
    await t.query(api.schoolRegistry.checkEmail, {
      email: `reviewer@${suffix}`,
      schoolId: 'thu_town',
    }),
  ).toMatchObject({ eligible: false });
  expect(
    await t.query(api.schoolRegistry.checkEmail, {
      email: `reviewer@${suffix}.evil.test`,
      schoolId,
    }),
  ).toMatchObject({ eligible: false });
});
test.each([
  'stud.buct.edu.cn',
  'grad.buct.edu.cn',
  'pku.org.cn',
  'mail.ccmu.edu.cn',
  'cnu.edu.cn',
  'cafa.edu.cn',
  'mail.mail.ccom.edu.cn',
  'mail.xs.ustb.edu.cn',
  'imap.buct.edu.cn',
  'ucas.edu.cn',
  'cams.ac.cn',
])('pending, affiliated, and portal-only candidate %s cannot register', async (suffix) => {
  const t = await legacy();
  await apply(t, await scan(t));
  expect(
    await t.query(api.schoolRegistry.checkEmail, { email: `reviewer@${suffix}` }),
  ).toMatchObject({ eligible: false });
});
