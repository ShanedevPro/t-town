import { convexTest } from 'convex-test';
import sharp from 'sharp';
import schema from './schema';
import { api, internal } from './_generated/api';
import { normalizeSponsorLogo } from './sponsorArtwork';

const modules = {
  './_generated/server.js': () => import('./_generated/server.js'),
  './sponsors.ts': () => import('./sponsors'),
  './sponsorArtwork.ts': () => import('./sponsorArtwork'),
};
const email = 'admin@mails.tsinghua.edu.cn';
const env = {
  TTOWN_ENV: process.env.TTOWN_ENV,
  TTOWN_ADMIN_EMAILS: process.env.TTOWN_ADMIN_EMAILS,
};
beforeEach(() => {
  process.env.TTOWN_ENV = 'development';
  process.env.TTOWN_ADMIN_EMAILS = email;
});
afterAll(() => {
  for (const [key, value] of Object.entries(env)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});
const make = () => {
  const t = convexTest(schema, modules);
  return {
    t,
    admin: t.withIdentity({
      subject: 'admin',
      tokenIdentifier: 'test|admin',
      email,
      emailVerified: true,
    }),
  };
};
const publicArgs = (locale: 'zh' | 'en' = 'zh') => ({
  locale,
  minuteBucket: Math.floor(Date.now() / 60000),
});
const fields = {
  sponsorName: '支持方',
  sponsorNameEn: 'Supporter',
  headlineZh: '品牌简介',
  headlineEn: 'Brand introduction',
  bodyZh: '提供支持',
  bodyEn: 'Provides support',
  ctaUrl: 'https://example.com',
  permanent: true,
  startsAt: 0,
  endsAt: Number.MAX_SAFE_INTEGER,
  builtinLogo: 'wjark',
  publish: true,
};

test('seeds ordered bilingual entries once, and never restores hidden records', async () => {
  const { t, admin } = make();
  expect(
    (await t.mutation(internal.sponsors.seedInitialAcknowledgements, {})).inserted,
  ).toHaveLength(3);
  const zh = await t.query(api.sponsors.getPublicActiveSponsorCampaigns, publicArgs());
  expect(zh.map((r) => r.sponsorName)).toEqual(['示例社区', '示例工具', '示例主机']);
  expect(
    (await t.query(api.sponsors.getPublicActiveSponsorCampaigns, publicArgs('en')))[0].sponsorName,
  ).toBe('Example community');
  for (const entry of zh)
    await admin.mutation(api.sponsors.archiveCampaign, { campaignId: entry.campaignId });
  expect(
    (await t.mutation(internal.sponsors.seedInitialAcknowledgements, {})).inserted,
  ).toHaveLength(0);
  expect(await t.query(api.sponsors.getPublicActiveSponsorCampaigns, publicArgs())).toEqual([]);
});

test('saves and publishes atomically, rejects stale edits, and keeps drafts private', async () => {
  const { t, admin } = make();
  const id = await admin.action(api.sponsors.saveAcknowledgement, { ...fields, publish: false });
  expect(await t.query(api.sponsors.getPublicActiveSponsorCampaigns, publicArgs())).toEqual([]);
  const record = (await admin.query(api.sponsors.listAcknowledgementsForAdmin, {}))[0];
  await admin.action(api.sponsors.saveAcknowledgement, {
    ...fields,
    campaignId: id,
    expectedUpdatedAt: record.updatedAt,
    sponsorNameEn: 'Updated supporter',
  });
  expect(
    (await t.query(api.sponsors.getPublicActiveSponsorCampaigns, publicArgs('en')))[0].sponsorName,
  ).toBe('Updated supporter');
  await expect(
    admin.action(api.sponsors.saveAcknowledgement, {
      ...fields,
      campaignId: id,
      expectedUpdatedAt: record.updatedAt,
    }),
  ).rejects.toThrow('changed');
  await expect(
    admin.action(api.sponsors.saveAcknowledgement, { ...fields, ctaUrl: 'javascript:alert(1)' }),
  ).rejects.toThrow();
  await expect(
    admin.action(api.sponsors.saveAcknowledgement, { ...fields, builtinLogo: 'constructor' }),
  ).rejects.toThrow('Invalid logo');
});

test('reorders the same public list and honors display dates', async () => {
  const { t, admin } = make();
  await t.mutation(internal.sponsors.seedInitialAcknowledgements, {});
  const records = await admin.query(api.sponsors.listAcknowledgementsForAdmin, {});
  await admin.mutation(api.sponsors.moveAcknowledgement, {
    campaignId: records[1]._id,
    direction: 'up',
  });
  expect(
    (await t.query(api.sponsors.getPublicActiveSponsorCampaigns, publicArgs()))[0].sponsorName,
  ).toBe('示例工具');
  await admin.action(api.sponsors.saveAcknowledgement, {
    ...fields,
    permanent: false,
    startsAt: Date.now() + 3600000,
    endsAt: Date.now() + 7200000,
  });
  expect(await t.query(api.sponsors.getPublicActiveSponsorCampaigns, publicArgs())).toHaveLength(3);
  await expect(
    admin.action(api.sponsors.saveAcknowledgement, {
      ...fields,
      permanent: false,
      startsAt: 1,
      endsAt: 2,
    }),
  ).rejects.toThrow('ended');
});

test('visitors can read published entries but cannot read admin data or mutate', async () => {
  const { t, admin } = make();
  const id = await admin.action(api.sponsors.saveAcknowledgement, fields);
  expect(await t.query(api.sponsors.getPublicActiveSponsorCampaigns, publicArgs())).toHaveLength(1);
  await expect(t.query(api.sponsors.listAcknowledgementsForAdmin, {})).rejects.toThrow();
  await expect(t.action(api.sponsors.saveAcknowledgement, fields)).rejects.toThrow();
  await expect(
    t.mutation(api.sponsors.moveAcknowledgement, { campaignId: id, direction: 'up' }),
  ).rejects.toThrow();
  await expect(t.mutation(api.sponsors.archiveCampaign, { campaignId: id })).rejects.toThrow();
  await expect(
    t.action(api.sponsorArtwork.uploadLogo, { bytes: new ArrayBuffer(8) }),
  ).rejects.toThrow();
});

test('normalizes logos without distortion and rejects unsupported or broken images', async () => {
  const png = await sharp({ create: { width: 600, height: 120, channels: 4, background: '#f90' } })
    .png()
    .toBuffer();
  const normalized = await normalizeSponsorLogo(png);
  const metadata = await sharp(normalized).metadata();
  expect(metadata).toMatchObject({ format: 'webp', width: 600, height: 120 });
  await expect(
    normalizeSponsorLogo(
      new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>'),
    ),
  ).rejects.toThrow();
  await expect(normalizeSponsorLogo(new Uint8Array([1, 2, 3]))).rejects.toThrow();
  await expect(normalizeSponsorLogo(new Uint8Array(2 * 1024 * 1024 + 1))).rejects.toThrow();
});

test('uploaded logos flow through storage, publication and safe replacement', async () => {
  const { t, admin } = make();
  const png = await sharp({ create: { width: 240, height: 60, channels: 4, background: '#369' } })
    .png()
    .toBuffer();
  const normalized = await normalizeSponsorLogo(png);
  const storageId = await t.run((ctx) =>
    ctx.storage.store(new Blob([normalized], { type: 'image/webp' })),
  );
  // convex-test 0.0.38 omits contentType when storing blobs; production includes it.
  await t.run((ctx) => ctx.db.patch(storageId as never, { contentType: 'image/webp' } as never));
  const { builtinLogo: _logo, ...content } = fields;
  const id = await admin.action(api.sponsors.saveAcknowledgement, {
    ...content,
    artworkStorageId: storageId,
  });
  const visible = await t.query(api.sponsors.getPublicActiveSponsorCampaigns, publicArgs());
  expect(visible[0].artworkUrl).toMatch(/^https?:/);
  const record = (await admin.query(api.sponsors.listAcknowledgementsForAdmin, {}))[0];
  await admin.action(api.sponsors.saveAcknowledgement, {
    ...fields,
    campaignId: id,
    expectedUpdatedAt: record.updatedAt,
  });
  expect(await t.run((ctx) => ctx.db.system.get(storageId))).toBeNull();
  expect(
    (await t.query(api.sponsors.getPublicActiveSponsorCampaigns, publicArgs()))[0].artworkUrl,
  ).toBe('/ai-town/assets/examples/partner.svg');
  const student = t.withIdentity({
    subject: 'student',
    tokenIdentifier: 'test|student',
    email: 'student@mails.tsinghua.edu.cn',
    emailVerified: true,
  });
  await expect(student.action(api.sponsors.saveAcknowledgement, fields)).rejects.toThrow(
    'Admin access',
  );
});
