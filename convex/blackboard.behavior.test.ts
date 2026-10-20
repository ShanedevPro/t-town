import { convexTest } from 'convex-test';
import { jest } from '@jest/globals';
import sharp from 'sharp';
import schema from './schema';
import { api, internal } from './_generated/api';
import { normalizeContactQr } from './blackboardArtwork';
const modules = {
  './_generated/server.js': () => import('./_generated/server.js'),
  './blackboard.ts': () => import('./blackboard'),
  './blackboardArtwork.ts': () => import('./blackboardArtwork'),
};
const oldEnv = {
  TTOWN_ENV: process.env.TTOWN_ENV,
  TTOWN_ADMIN_EMAILS: process.env.TTOWN_ADMIN_EMAILS,
};
beforeEach(() => {
  jest.useFakeTimers();
  process.env.TTOWN_ENV = 'development';
  process.env.TTOWN_ADMIN_EMAILS = 'admin@mails.tsinghua.edu.cn';
});
afterEach(() => {
  jest.clearAllTimers();
  jest.useRealTimers();
});
afterAll(() => {
  for (const [key, value] of Object.entries(oldEnv)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});
function setup() {
  const t = convexTest(schema, modules);
  return {
    t,
    admin: t.withIdentity({
      subject: 'admin',
      tokenIdentifier: 'test|admin',
      email: 'admin@mails.tsinghua.edu.cn',
      emailVerified: true,
    }),
  };
}
const fields = {
  email: '',
  emailEnabled: true,
  wechatEnabled: true,
  wechatTitleZh: '微信交流群',
  wechatTitleEn: 'WeChat group',
};
const publicArgs = (locale: 'zh' | 'en' = 'zh') => ({
  locale,
  minuteBucket: Math.floor(Date.now() / 60000),
});

test('unconfigured contacts remain hidden and support email can be added later', async () => {
  const { t, admin } = setup();
  expect(await t.query(api.blackboard.getPublicContacts, publicArgs())).toBeNull();
  const first = await admin.action(api.blackboard.saveContacts, fields);
  expect(await t.query(api.blackboard.getPublicContacts, publicArgs())).toBeNull();
  const next = await admin.action(api.blackboard.saveContacts, {
    ...fields,
    email: 'support@example.com',
    expectedUpdatedAt: first.updatedAt,
  });
  expect(await t.query(api.blackboard.getPublicContacts, publicArgs())).toEqual({
    email: 'support@example.com',
  });
  await admin.action(api.blackboard.saveContacts, {
    ...fields,
    email: 'support@example.com',
    emailEnabled: false,
    expectedUpdatedAt: next.updatedAt,
  });
  expect(await t.query(api.blackboard.getPublicContacts, publicArgs())).toBeNull();
});
test('admin updates reject stale revisions and malformed email without changing public data', async () => {
  const { t, admin } = setup();
  const saved = await admin.action(api.blackboard.saveContacts, {
    ...fields,
    email: 'support@example.com',
  });
  await expect(
    admin.action(api.blackboard.saveContacts, { ...fields, email: 'stale@example.com' }),
  ).rejects.toThrow('changed');
  await expect(
    admin.action(api.blackboard.saveContacts, {
      ...fields,
      email: 'support@example.com\r\nBcc:other@example.com',
      expectedUpdatedAt: saved.updatedAt,
    }),
  ).rejects.toThrow('email');
  expect(await t.query(api.blackboard.getPublicContacts, publicArgs())).toEqual({
    email: 'support@example.com',
  });
});
test('visitors only read the public projection; settings and upload remain admin-only', async () => {
  const { t, admin } = setup();
  await admin.action(api.blackboard.saveContacts, { ...fields, email: 'support@example.com' });
  const publicView = await t.query(api.blackboard.getPublicContacts, publicArgs());
  expect(Object.keys(publicView!)).toEqual(['email']);
  await expect(t.query(api.blackboard.getContactsForAdmin, {})).rejects.toThrow();
  await expect(t.action(api.blackboard.saveContacts, fields)).rejects.toThrow();
  await expect(
    t.action(api.blackboardArtwork.uploadQr, { bytes: new ArrayBuffer(8) }),
  ).rejects.toThrow();
  const student = t.withIdentity({
    subject: 'student',
    tokenIdentifier: 'test|student',
    email: 'student@mails.tsinghua.edu.cn',
    emailVerified: true,
  });
  await expect(student.action(api.blackboard.saveContacts, fields)).rejects.toThrow('Admin');
});
test('QR content localizes, expires independently of email, and referenced images survive cleanup', async () => {
  const { t, admin } = setup();
  const image = await sharp({
    create: { width: 300, height: 400, channels: 3, background: '#fff' },
  })
    .png()
    .toBuffer();
  const qrStorageId = await admin.action(api.blackboardArtwork.uploadQr, {
    bytes: new Uint8Array(image).buffer,
  });
  // convex-test 0.0.38 omits the real storage contentType metadata.
  await t.run((ctx) => ctx.db.patch(qrStorageId as never, { contentType: 'image/png' } as never));
  const saved = await admin.action(api.blackboard.saveContacts, {
    ...fields,
    email: 'support@example.com',
    qrStorageId,
    qrExpiresAt: Date.now() + 3600000,
  });
  expect((await t.query(api.blackboard.getPublicContacts, publicArgs('en')))?.wechat?.title).toBe(
    'WeChat group',
  );
  expect((await t.query(api.blackboard.getPublicContacts, publicArgs()))?.wechat?.title).toBe(
    '微信交流群',
  );
  expect(
    (await t.query(api.blackboard.getPublicContacts, publicArgs()))?.wechat?.expiresAt,
  ).toBeGreaterThan(Date.now());
  await t.mutation(internal.blackboard.cleanupQr, { storageId: qrStorageId });
  expect(await t.run((ctx) => ctx.db.system.get(qrStorageId))).not.toBeNull();
  const expired = await admin.action(api.blackboard.saveContacts, {
    ...fields,
    email: 'support@example.com',
    qrStorageId,
    qrExpiresAt: Date.now() - 1000,
    expectedUpdatedAt: saved.updatedAt,
  });
  expect(await t.query(api.blackboard.getPublicContacts, publicArgs())).toEqual({
    email: 'support@example.com',
  });
  await admin.action(api.blackboard.saveContacts, {
    ...fields,
    expectedUpdatedAt: expired.updatedAt,
  });
  await t.mutation(internal.blackboard.cleanupQr, { storageId: qrStorageId });
  expect(await t.run((ctx) => ctx.db.system.get(qrStorageId))).toBeNull();
});
test('QR normalization preserves the full image and emits lossless static PNG', async () => {
  const source = await sharp({
    create: { width: 320, height: 440, channels: 4, background: '#fff' },
  })
    .png()
    .toBuffer();
  const result = await normalizeContactQr(source);
  expect(await sharp(result).metadata()).toMatchObject({ format: 'png', width: 320, height: 440 });
  await expect(normalizeContactQr(new TextEncoder().encode('<svg/>'))).rejects.toThrow();
  await expect(normalizeContactQr(new Uint8Array(4 * 1024 * 1024 + 1))).rejects.toThrow('4 MB');
  await expect(normalizeContactQr(new Uint8Array([1, 2, 3]))).rejects.toThrow();
});

test('group QR download requires a verified account and returns only the active image', async () => {
  const { t, admin } = setup();
  const image = await sharp({
    create: { width: 100, height: 100, channels: 3, background: '#fff' },
  })
    .png()
    .toBuffer();
  const bytes = new Uint8Array(image).buffer;
  const qrStorageId = await admin.action(api.blackboardArtwork.uploadQr, { bytes });
  await t.run((ctx) => ctx.db.patch(qrStorageId as never, { contentType: 'image/png' } as never));
  const saved = await admin.action(api.blackboard.saveContacts, {
    ...fields,
    qrStorageId,
    qrExpiresAt: Date.now() + 1000,
  });
  const student = t.withIdentity({
    subject: 'student',
    tokenIdentifier: 'test|student',
    email: 'student@mails.tsinghua.edu.cn',
    emailVerified: true,
  });
  const download = await student.action(api.blackboard.downloadGroupQr, {});
  expect(download.contentType).toBe('image/png');
  expect(download.bytes.byteLength).toBeGreaterThan(0);
  const expected = await t.run(async (ctx) => (await ctx.storage.get(qrStorageId))!.arrayBuffer());
  expect(new Uint8Array(download.bytes)).toEqual(new Uint8Array(expected));
  const candidate = t.withIdentity({
    subject: 'candidate',
    tokenIdentifier: 'test|candidate',
    email: 'candidate@example.com',
    emailVerified: true,
  });
  expect(
    (await candidate.action(api.blackboard.downloadGroupQr, {})).bytes.byteLength,
  ).toBeGreaterThan(0);
  const unverified = t.withIdentity({
    subject: 'unverified',
    email: 'candidate@example.com',
    emailVerified: false,
  });
  await expect(unverified.action(api.blackboard.downloadGroupQr, {})).rejects.toThrow('Sign in');
  await expect(t.action(api.blackboard.downloadGroupQr, {})).rejects.toThrow('Sign in');
  await admin.action(api.blackboard.saveContacts, {
    ...fields,
    qrStorageId,
    qrExpiresAt: Date.now() - 1,
    expectedUpdatedAt: saved.updatedAt,
  });
  await expect(student.action(api.blackboard.downloadGroupQr, {})).rejects.toThrow('expired');
});
