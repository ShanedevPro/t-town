'use node';

import { makeFunctionReference } from 'convex/server';
import { ConvexError, v } from 'convex/values';
import sharp from 'sharp';
import type { Id } from './_generated/dataModel';
import { action, internalAction, type ActionCtx } from './_generated/server';
import { campusIdentityArgValidators, requireAdminActor } from './campus/identity';
import {
  MAX_SPONSOR_ARTWORK_BYTES,
  SPONSOR_ARTWORK_HEIGHT,
  SPONSOR_ARTWORK_WIDTH,
  type SponsorArtworkInspection,
} from './campus/sponsorArtwork';

const registerUploadedArtworkMutation = makeFunctionReference<
  'mutation',
  {
    storageId: Id<'_storage'>;
    adminTokenIdentifier: string;
    adminEmail: string;
    adminUniversityId: string;
  },
  Id<'_storage'>
>('sponsors:registerUploadedArtworkInternal');

type SponsorArtworkActor = {
  adminTokenIdentifier: string;
  adminEmail: string;
  adminUniversityId: string;
};

type SponsorArtworkActionContext = Pick<ActionCtx, 'runMutation' | 'storage'>;

export const uploadArtwork = action({
  args: {
    bytes: v.bytes(),
    ...campusIdentityArgValidators,
  },
  handler: async (ctx, args) => {
    const actor = await requireAdminActor(ctx, args);
    return await storeSponsorArtwork(ctx, args.bytes, {
      adminTokenIdentifier: actor.tokenIdentifier,
      adminEmail: actor.verifiedEmail,
      adminUniversityId: actor.universityId,
    });
  },
});

export async function storeSponsorArtwork(
  ctx: SponsorArtworkActionContext,
  sourceBytes: ArrayBuffer,
  actor: SponsorArtworkActor,
) {
  const bytes = new Uint8Array(sourceBytes);
  await inspectSponsorArtwork(bytes);

  let storageId: Id<'_storage'>;
  try {
    storageId = await ctx.storage.store(new Blob([bytes], { type: 'image/webp' }));
  } catch (error) {
    logSponsorArtworkFailure('store', error);
    throw new ConvexError({
      code: 'SPONSOR_ARTWORK_STORE_FAILED',
      message: 'Sponsor artwork could not be stored.',
    });
  }

  try {
    return await ctx.runMutation(registerUploadedArtworkMutation, {
      storageId,
      ...actor,
    });
  } catch (error) {
    logSponsorArtworkFailure('register', error);
    try {
      await ctx.storage.delete(storageId);
    } catch (cleanupError) {
      logSponsorArtworkFailure('rollback', cleanupError);
    }
    throw new ConvexError({
      code: 'SPONSOR_ARTWORK_REGISTER_FAILED',
      message: 'Sponsor artwork could not be registered.',
    });
  }
}

export const validateStoredArtwork = internalAction({
  args: { storageId: v.id('_storage') },
  handler: async (ctx, args) => {
    const blob = await ctx.storage.get(args.storageId);
    if (!blob) throw new ConvexError('Sponsor artwork was not found.');
    return await inspectSponsorArtwork(new Uint8Array(await blob.arrayBuffer()));
  },
});

export async function inspectSponsorArtwork(bytes: Uint8Array): Promise<SponsorArtworkInspection> {
  if (bytes.byteLength <= 0 || bytes.byteLength > MAX_SPONSOR_ARTWORK_BYTES) {
    throw new ConvexError('Sponsor artwork must be 150 KB or smaller.');
  }

  try {
    const image = sharp(bytes, {
      failOn: 'error',
      limitInputPixels: SPONSOR_ARTWORK_WIDTH * SPONSOR_ARTWORK_HEIGHT,
      animated: true,
    });
    const metadata = await image.metadata();
    if (
      metadata.format !== 'webp' ||
      metadata.width !== SPONSOR_ARTWORK_WIDTH ||
      metadata.height !== SPONSOR_ARTWORK_HEIGHT ||
      (metadata.pages ?? 1) !== 1
    ) {
      throw new Error('invalid-metadata');
    }
    await image.clone().raw().toBuffer();
    return {
      format: 'webp',
      width: metadata.width,
      height: metadata.height,
    };
  } catch {
    throw new ConvexError('Sponsor artwork must be a complete, single-frame 320×120 WebP image.');
  }
}

function logSponsorArtworkFailure(stage: 'store' | 'register' | 'rollback', error: unknown) {
  const message = error instanceof Error ? error.message : String(error);
  console.error(`[sponsor-artwork:${stage}] ${message}`);
}

export async function normalizeSponsorLogo(source: Uint8Array): Promise<Uint8Array> {
  if (!source.length || source.length > 2 * 1024 * 1024)
    throw new ConvexError('Use a PNG, JPEG or WebP logo up to 2 MB.');
  try {
    const image = sharp(source, { failOn: 'error', limitInputPixels: 16_777_216, animated: true });
    const meta = await image.metadata();
    if (!['png', 'jpeg', 'webp'].includes(meta.format ?? '') || (meta.pages ?? 1) !== 1)
      throw new Error('format');
    const bytes = await image
      .rotate()
      .resize({ width: 1024, height: 512, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 90 })
      .toBuffer();
    if (bytes.length > MAX_SPONSOR_ARTWORK_BYTES) throw new Error('size');
    return new Uint8Array(bytes);
  } catch {
    throw new ConvexError(
      'Use a static PNG, JPEG or WebP logo with a simpler image or smaller dimensions.',
    );
  }
}

export const uploadLogo = action({
  args: { bytes: v.bytes(), ...campusIdentityArgValidators },
  handler: async (ctx, args) => {
    const actor = await requireAdminActor(ctx, args);
    const bytes = await normalizeSponsorLogo(new Uint8Array(args.bytes));
    const storageId = await ctx.storage.store(new Blob([bytes], { type: 'image/webp' }));
    try {
      await ctx.runMutation(registerUploadedArtworkMutation, {
        storageId,
        adminTokenIdentifier: actor.tokenIdentifier,
        adminEmail: actor.verifiedEmail,
        adminUniversityId: actor.universityId,
      });
      return storageId;
    } catch (error) {
      await ctx.storage.delete(storageId);
      throw error;
    }
  },
});

export const validateStoredLogo = internalAction({
  args: { storageId: v.id('_storage') },
  handler: async (ctx, args) => {
    const blob = await ctx.storage.get(args.storageId);
    if (!blob || blob.type !== 'image/webp' || blob.size > MAX_SPONSOR_ARTWORK_BYTES)
      throw new ConvexError('Invalid logo.');
    await normalizeSponsorLogo(new Uint8Array(await blob.arrayBuffer()));
    return true;
  },
});
