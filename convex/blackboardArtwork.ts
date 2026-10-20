'use node';
import sharp from 'sharp';
import { ConvexError, v } from 'convex/values';
import { makeFunctionReference } from 'convex/server';
import { action, internalAction } from './_generated/server';
import { campusIdentityArgValidators, requireAdminActor } from './campus/identity';

export async function normalizeContactQr(bytes: Uint8Array) {
  if (!bytes.byteLength || bytes.byteLength > 4 * 1024 * 1024)
    throw new ConvexError('QR image must be 4 MB or smaller.');
  try {
    const image = sharp(bytes, { failOn: 'error', limitInputPixels: 16_777_216, animated: true });
    const metadata = await image.metadata();
    if (!['png', 'jpeg', 'webp'].includes(metadata.format || '') || (metadata.pages ?? 1) !== 1)
      throw new Error('format');
    // Preserve the full image and QR quiet zone. Lossless output avoids JPEG/WebP artifacts.
    const result = await image
      .rotate()
      .resize({
        width: 2048,
        height: 2048,
        fit: 'inside',
        withoutEnlargement: true,
        kernel: 'nearest',
      })
      .png({ compressionLevel: 9 })
      .toBuffer();
    if (result.byteLength > 2 * 1024 * 1024) throw new Error('size');
    return new Uint8Array(result);
  } catch {
    throw new ConvexError('Use a complete, static PNG, JPEG or WebP QR image.');
  }
}
export const uploadQr = action({
  args: { bytes: v.bytes(), ...campusIdentityArgValidators },
  handler: async (ctx, args) => {
    const actor = await requireAdminActor(ctx, args);
    const bytes = await normalizeContactQr(new Uint8Array(args.bytes));
    const storageId = await ctx.storage.store(new Blob([bytes], { type: 'image/png' }));
    try {
      await ctx.runMutation(makeFunctionReference<'mutation'>('blackboard:registerQr'), {
        storageId,
        actorToken: actor.tokenIdentifier,
        actorEmail: actor.verifiedEmail,
        universityId: actor.universityId,
      });
      return storageId;
    } catch (error) {
      await ctx.storage.delete(storageId);
      throw error;
    }
  },
});
export const validateQr = internalAction({
  args: { storageId: v.id('_storage') },
  handler: async (ctx, args) => {
    const blob = await ctx.storage.get(args.storageId);
    if (!blob || blob.type !== 'image/png' || blob.size > 2 * 1024 * 1024)
      throw new ConvexError('Invalid QR image.');
    await normalizeContactQr(new Uint8Array(await blob.arrayBuffer()));
  },
});

// Operator-only release step: the supplied QR is normalized losslessly, never regenerated.
export const installCommunityContacts = internalAction({
  args: { bytes: v.bytes(), expiresAt: v.number(), expectedUpdatedAt: v.optional(v.number()) },
  handler: async (ctx, args): Promise<{ updatedAt: number; qrUrl: string | null }> => {
    if (!Number.isFinite(args.expiresAt) || args.expiresAt <= Date.now())
      throw new ConvexError('QR code has expired.');
    const bytes = await normalizeContactQr(new Uint8Array(args.bytes));
    const storageId = await ctx.storage.store(new Blob([bytes], { type: 'image/png' }));
    try {
      return await ctx.runMutation(
        makeFunctionReference<'mutation'>('blackboard:saveContactsInternal'),
        {
          email: 'support@example.invalid',
          emailEnabled: true,
          wechatEnabled: true,
          wechatTitleZh: 'T-Town 微信交流群',
          wechatTitleEn: 'T-Town WeChat community',
          qrStorageId: storageId,
          qrExpiresAt: args.expiresAt,
          expectedUpdatedAt: args.expectedUpdatedAt,
          actorToken: 'release:partner-community',
          actorEmail: '',
          universityId: 'thu_town',
        },
      );
    } catch (error) {
      await ctx.storage.delete(storageId);
      throw error;
    }
  },
});
