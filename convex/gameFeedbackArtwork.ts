'use node';
import sharp from 'sharp';
import type { Id } from './_generated/dataModel';
import { v, ConvexError } from 'convex/values';
import { action } from './_generated/server';
import { internal } from './_generated/api';
import {
  campusIdentityArgValidators,
  requireInvitedCampusActor,
  requireAdminActor,
} from './campus/identity';
import { FEEDBACK_MAX_IMAGE_BYTES } from '../shared/gameFeedback';
export async function normalizeFeedbackImage(bytes: Uint8Array) {
  if (!bytes.length || bytes.length > FEEDBACK_MAX_IMAGE_BYTES)
    throw new ConvexError('invalid_image');
  try {
    const image = sharp(bytes, { failOn: 'error', limitInputPixels: 16_777_216, animated: true });
    const meta = await image.metadata();
    if (!['png', 'jpeg', 'webp'].includes(meta.format ?? '') || (meta.pages ?? 1) !== 1)
      throw new Error('format');
    const result = await image
      .rotate()
      .resize({ width: 1600, height: 1600, fit: 'inside', withoutEnlargement: true })
      .png()
      .toBuffer();
    if (result.length > FEEDBACK_MAX_IMAGE_BYTES) throw new Error('size');
    return new Uint8Array(result);
  } catch {
    throw new ConvexError('invalid_image');
  }
}
export const upload = action({
  args: { ...campusIdentityArgValidators, requestId: v.string(), bytes: v.bytes() },
  handler: async (ctx, args): Promise<Id<'gameFeedbackUploads'>> => {
    await requireInvitedCampusActor(ctx, args);
    const row = await ctx.runMutation(internal.gameFeedback.beginUpload, argsWithoutBytes(args));
    if (row.storageId) return row._id;
    const bytes = await normalizeFeedbackImage(new Uint8Array(args.bytes));
    const storageId = await ctx.storage.store(new Blob([bytes], { type: 'image/png' }));
    try {
      return await ctx.runMutation(internal.gameFeedback.finishUpload, {
        simulatedEmail: args.simulatedEmail,
        tokenIdentifier: args.tokenIdentifier,
        uploadId: row._id,
        storageId,
      });
    } catch (error) {
      await ctx.storage.delete(storageId);
      throw error;
    }
  },
});
function argsWithoutBytes({
  bytes: _bytes,
  ...args
}: {
  bytes: ArrayBuffer;
  requestId: string;
  simulatedEmail?: string;
  tokenIdentifier?: string;
}) {
  return args;
}
export const read = action({
  args: { ...campusIdentityArgValidators, reportId: v.id('gameFeedback') },
  handler: async (ctx, args): Promise<ArrayBuffer> => {
    await requireAdminActor(ctx, args);
    const id = await ctx.runQuery(internal.gameFeedback.screenshot, args);
    if (!id) throw new ConvexError('image_unavailable');
    const blob = await ctx.storage.get(id);
    if (!blob || blob.type !== 'image/png' || blob.size > FEEDBACK_MAX_IMAGE_BYTES)
      throw new ConvexError('image_unavailable');
    return await blob.arrayBuffer();
  },
});
