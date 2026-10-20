'use node';
import sharp from 'sharp';
import { ConvexError, v } from 'convex/values';
import { makeFunctionReference } from 'convex/server';
import { action } from './_generated/server';
import type { Id } from './_generated/dataModel';
const authorize = makeFunctionReference<
  'query',
  { tokenIdentifier?: string; verifiedEmail?: string },
  { tokenIdentifier: string; verifiedEmail: string }
>('profilePortraitRecords:authorize');
const register = makeFunctionReference<
  'mutation',
  { tokenIdentifier: string; verifiedEmail: string; storageId: Id<'_storage'> },
  null
>('profilePortraitRecords:registerUpload');
export type PortraitCrop = { x: number; y: number; size: number };
export async function normalizePortrait(bytes: ArrayBuffer, crop: PortraitCrop) {
  if (bytes.byteLength === 0 || bytes.byteLength > 5 * 1024 * 1024)
    throw new ConvexError('Use a JPEG, PNG or WebP image up to 5 MB.');
  if (
    ![crop.x, crop.y, crop.size].every(Number.isFinite) ||
    crop.x < 0 ||
    crop.y < 0 ||
    crop.size <= 0 ||
    crop.x + crop.size > 1.00001 ||
    crop.y + crop.size > 1.00001
  )
    throw new ConvexError('Invalid square crop.');
  try {
    const image = sharp(new Uint8Array(bytes), {
      animated: true,
      failOn: 'error',
      limitInputPixels: 40_000_000,
    });
    const meta = await image.metadata();
    if (
      !['jpeg', 'png', 'webp'].includes(meta.format ?? '') ||
      (meta.pages ?? 1) !== 1 ||
      !meta.width ||
      !meta.height
    )
      throw new Error('Unsupported image');
    // Force complete decoding; keep coordinates relative to the original raster.
    const decoded = await image.clone().rotate().raw().toBuffer({ resolveWithObject: true });
    const raster = sharp(decoded.data, {
      raw: {
        width: decoded.info.width,
        height: decoded.info.height,
        channels: decoded.info.channels,
      },
    });
    const edge = Math.max(decoded.info.width, decoded.info.height);
    const width = Math.max(1, Math.round(edge * crop.size));
    const left = Math.round(edge * crop.x);
    const top = Math.round(edge * crop.y);
    if (left + width > decoded.info.width || top + width > decoded.info.height)
      throw new Error('Crop outside image');
    return await raster
      .extract({ left, top, width, height: width })
      .resize(512, 512)
      .webp({ quality: 86 })
      .toBuffer();
  } catch {
    throw new ConvexError('Use a valid static JPEG, PNG or WebP image.');
  }
}
export const upload = action({
  args: {
    bytes: v.bytes(),
    crop: v.object({ x: v.number(), y: v.number(), size: v.number() }),
    tokenIdentifier: v.optional(v.string()),
    verifiedEmail: v.optional(v.string()),
  },
  handler: async (ctx, args): Promise<{ portraitStorageId: string; portraitUrl: string }> => {
    const owner = await ctx.runQuery(authorize, {
      tokenIdentifier: args.tokenIdentifier,
      verifiedEmail: args.verifiedEmail,
    });
    const normalized = await normalizePortrait(args.bytes, args.crop);
    const id = await ctx.storage.store(new Blob([normalized], { type: 'image/webp' }));
    try {
      await ctx.runMutation(register, { ...owner, storageId: id });
      const url = await ctx.storage.getUrl(id);
      if (!url) throw new Error('Missing portrait');
      return { portraitStorageId: id, portraitUrl: url };
    } catch (error) {
      await ctx.storage.delete(id);
      throw error;
    }
  },
});
