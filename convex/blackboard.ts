import { v, ConvexError } from 'convex/values';
import { makeFunctionReference } from 'convex/server';
import {
  action,
  query,
  internalQuery,
  internalMutation,
  type MutationCtx,
} from './_generated/server';
import type { Id } from './_generated/dataModel';
import { campusIdentityArgValidators, requireAdminActor } from './campus/identity';
import { assertCurrentSponsorMinuteBucket } from './sponsors';
import { localCommunityContact } from '../data/communityQr';

export const contactFields = {
  email: v.string(),
  emailEnabled: v.boolean(),
  wechatEnabled: v.boolean(),
  wechatTitleZh: v.string(),
  wechatTitleEn: v.string(),
  qrStorageId: v.optional(v.id('_storage')),
  qrExpiresAt: v.optional(v.number()),
  expectedUpdatedAt: v.optional(v.number()),
};
export const getContactsForAdmin = query({
  args: campusIdentityArgValidators,
  handler: async (ctx, args) => {
    await requireAdminActor(ctx, args);
    const record = await ctx.db.query('blackboardContacts').unique();
    return record
      ? {
          ...record,
          qrUrl: record.qrStorageId ? await ctx.storage.getUrl(record.qrStorageId) : null,
        }
      : null;
  },
});
export const getPublicContacts = query({
  args: { locale: v.union(v.literal('zh'), v.literal('en')), minuteBucket: v.number() },
  handler: async (ctx, args) => {
    const now = Date.now();
    assertCurrentSponsorMinuteBucket(args.minuteBucket, now);
    const record = await ctx.db.query('blackboardContacts').unique();
    if (!record) return process.env.TTOWN_ENV === 'development' && process.env.TTOWN_LOCAL_COMMUNITY_QR === 'true'
      ? localCommunityContact(args.locale, now) : null;
    const email = record.emailEnabled && record.email ? record.email : undefined;
    const qrUrl =
      record.wechatEnabled &&
      record.qrStorageId &&
      (!record.qrExpiresAt || record.qrExpiresAt > now)
        ? await ctx.storage.getUrl(record.qrStorageId)
        : null;
    return email || qrUrl
      ? {
          email,
          wechat: qrUrl
            ? {
                title: args.locale === 'en' ? record.wechatTitleEn : record.wechatTitleZh,
                qrUrl,
                ...(record.qrExpiresAt ? { expiresAt: record.qrExpiresAt } : {}),
              }
            : undefined,
        }
      : null;
  },
});
// Only the currently published group image can be downloaded; callers cannot choose a storage ID.
export const getActiveGroupQr = internalQuery({
  args: {},
  handler: async (ctx) => {
    const record = await ctx.db.query('blackboardContacts').unique();
    if (
      !record?.wechatEnabled ||
      !record.qrStorageId ||
      (record.qrExpiresAt && record.qrExpiresAt <= Date.now())
    )
      return null;
    return { storageId: record.qrStorageId, expiresAt: record.qrExpiresAt };
  },
});
export const downloadGroupQr = action({
  args: {},
  handler: async (ctx): Promise<{ bytes: ArrayBuffer; contentType: string }> => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity?.email || identity.emailVerified !== true) {
      throw new ConvexError('Sign in with a verified email.');
    }
    const queryRef = makeFunctionReference<
      'query',
      Record<string, never>,
      { storageId: Id<'_storage'>; expiresAt?: number } | null
    >('blackboard:getActiveGroupQr');
    const qr = await ctx.runQuery(queryRef, {});
    if (!qr) throw new ConvexError('Group QR is unavailable or expired.');
    const blob = await ctx.storage.get(qr.storageId);
    if (!blob || blob.type !== 'image/png' || blob.size > 2 * 1024 * 1024)
      throw new ConvexError('Group QR is unavailable.');
    const current = await ctx.runQuery(queryRef, {});
    if (!current || current.storageId !== qr.storageId)
      throw new ConvexError('Group QR changed. Please retry.');
    return { bytes: await blob.arrayBuffer(), contentType: blob.type };
  },
});

export const saveContacts = action({
  args: { ...contactFields, ...campusIdentityArgValidators },
  handler: async (ctx, args): Promise<{ updatedAt: number; qrUrl: string | null }> => {
    const actor = await requireAdminActor(ctx, args);
    if (args.qrStorageId)
      await ctx.runAction(makeFunctionReference<'action'>('blackboardArtwork:validateQr'), {
        storageId: args.qrStorageId,
      });
    const { simulatedEmail: _email, tokenIdentifier: _token, ...fields } = args;
    return ctx.runMutation(makeFunctionReference<'mutation'>('blackboard:saveContactsInternal'), {
      ...fields,
      actorToken: actor.tokenIdentifier,
      actorEmail: actor.verifiedEmail,
      universityId: actor.universityId,
    });
  },
});
export const saveContactsInternal = internalMutation({
  args: {
    ...contactFields,
    actorToken: v.string(),
    actorEmail: v.string(),
    universityId: v.string(),
  },
  handler: async (ctx, args) => {
    const old = await ctx.db.query('blackboardContacts').unique();
    if (args.expectedUpdatedAt !== old?.updatedAt)
      throw new ConvexError('Settings changed. Reload before saving.');
    const email = args.email.trim();
    if (
      email &&
      (email.length > 254 ||
        !/^[A-Za-z0-9.!#$&'*+\/=^_`{|}~-]+@[A-Za-z0-9](?:[A-Za-z0-9.-]*[A-Za-z0-9])?\.[A-Za-z]{2,}$/.test(
          email,
        ))
    )
      throw new ConvexError('Enter a valid email address.');
    const wechatTitleZh = args.wechatTitleZh.trim();
    const wechatTitleEn = args.wechatTitleEn.trim();
    if (!wechatTitleZh || wechatTitleZh.length > 40 || !wechatTitleEn || wechatTitleEn.length > 80)
      throw new ConvexError('Enter a short group name in both languages.');
    if (
      args.qrExpiresAt !== undefined &&
      (!Number.isFinite(args.qrExpiresAt) || args.qrExpiresAt <= 0)
    )
      throw new ConvexError('Invalid QR expiry time.');
    if (args.qrStorageId) {
      const meta = await ctx.db.system.get(args.qrStorageId);
      if (!meta || meta.contentType !== 'image/png' || meta.size > 2 * 1024 * 1024)
        throw new ConvexError('Invalid QR image.');
    }
    const updatedAt = Math.max(Date.now(), (old?.updatedAt ?? 0) + 1);
    const value = {
      email,
      emailEnabled: args.emailEnabled,
      wechatEnabled: args.wechatEnabled,
      wechatTitleZh,
      wechatTitleEn,
      qrStorageId: args.qrStorageId,
      qrExpiresAt: args.qrExpiresAt,
      updatedAt,
      updatedBy: args.actorToken,
    };
    const id = old ? old._id : await ctx.db.insert('blackboardContacts', value);
    if (old) await ctx.db.patch(id, value);
    if (old?.qrStorageId && old.qrStorageId !== args.qrStorageId)
      await ctx.scheduler.runAfter(
        5 * 60 * 1000,
        makeFunctionReference<'mutation'>('blackboard:cleanupQr'),
        { storageId: old.qrStorageId },
      );
    await audit(
      ctx,
      args.actorToken,
      args.actorEmail,
      args.universityId,
      'update_blackboard_contacts',
      id,
    );
    return {
      updatedAt,
      qrUrl: args.qrStorageId ? await ctx.storage.getUrl(args.qrStorageId) : null,
    };
  },
});
export const registerQr = internalMutation({
  args: {
    storageId: v.id('_storage'),
    actorToken: v.string(),
    actorEmail: v.string(),
    universityId: v.string(),
  },
  handler: async (ctx, args) => {
    await ctx.scheduler.runAfter(
      24 * 60 * 60 * 1000,
      makeFunctionReference<'mutation'>('blackboard:cleanupQr'),
      { storageId: args.storageId },
    );
    await audit(
      ctx,
      args.actorToken,
      args.actorEmail,
      args.universityId,
      'upload_blackboard_qr',
      args.storageId,
    );
  },
});
export const cleanupQr = internalMutation({
  args: { storageId: v.id('_storage') },
  handler: async (ctx, args) => {
    const used = await ctx.db
      .query('blackboardContacts')
      .filter((q) => q.eq(q.field('qrStorageId'), args.storageId))
      .first();
    if (!used && (await ctx.db.system.get(args.storageId)))
      await ctx.storage.delete(args.storageId);
  },
});
async function audit(
  ctx: MutationCtx,
  adminTokenIdentifier: string,
  adminEmail: string,
  universityId: string,
  action: string,
  targetId: Id<'blackboardContacts'> | Id<'_storage'>,
) {
  await ctx.db.insert('campusAdminAuditLogs', {
    adminTokenIdentifier,
    adminEmail,
    universityId,
    action,
    targetId,
    targetTable: 'blackboardContacts',
    createdAt: Date.now(),
  });
}
