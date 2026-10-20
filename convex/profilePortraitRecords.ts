import { ConvexError, v } from 'convex/values';
import { internalMutation, internalQuery } from './_generated/server';
import type { Id } from './_generated/dataModel';
import type { MutationCtx } from './_generated/server';
import { requireBetaGrant } from './betaAccess/gate';
import { resolveEntryIdentity } from './campusEntry';
import { accountAccess } from './schoolRegistry/access';
import { makeFunctionReference } from 'convex/server';
export const authorize = internalQuery({
  args: { tokenIdentifier: v.optional(v.string()), verifiedEmail: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const identity = await resolveEntryIdentity(ctx, args);
    if (!identity.tokenIdentifier || !identity.verifiedEmail)
      throw new ConvexError('Sign in with a verified email.');
    const access = await accountAccess(ctx.db, identity.tokenIdentifier, identity.verifiedEmail);
    if (access.revoked || (!access.admitted && access.classification.status !== 'supported'))
      throw new ConvexError('Account cannot upload a portrait.');
    await requireBetaGrant(ctx, identity.tokenIdentifier, identity.verifiedEmail);
    return { tokenIdentifier: identity.tokenIdentifier, verifiedEmail: identity.verifiedEmail };
  },
});
export const registerUpload = internalMutation({
  args: { tokenIdentifier: v.string(), verifiedEmail: v.string(), storageId: v.id('_storage') },
  handler: async (ctx, args) => {
    const access = await accountAccess(ctx.db, args.tokenIdentifier, args.verifiedEmail);
    if (access.revoked) throw new ConvexError('Account revoked.');
    await requireBetaGrant(ctx, args.tokenIdentifier, args.verifiedEmail);
    const now = Date.now();
    const id = await ctx.db.insert('profilePortraitUploads', {
      tokenIdentifier: args.tokenIdentifier,
      storageId: args.storageId,
      status: 'pending',
      createdAt: now,
      updatedAt: now,
    });
    await ctx.scheduler.runAfter(
      24 * 60 * 60 * 1000,
      makeFunctionReference<'mutation'>('profilePortraitRecords:expireUpload'),
      { id },
    );
  },
});
export const expireUpload = internalMutation({
  args: { id: v.id('profilePortraitUploads') },
  handler: async (ctx, args) => {
    const row = await ctx.db.get(args.id);
    if (!row || row.status === 'active') return;
    await ctx.storage.delete(row.storageId);
    await ctx.db.delete(row._id);
  },
});
export async function attachPortrait(
  ctx: MutationCtx,
  token: string,
  requested?: string,
  previous?: string,
) {
  if (requested) {
    const id = requested as Id<'_storage'>;
    if (!id) throw new ConvexError('Invalid portrait upload.');
    const upload = await ctx.db
      .query('profilePortraitUploads')
      .withIndex('byStorage', (q) => q.eq('storageId', id))
      .unique();
    if (!upload || upload.tokenIdentifier !== token || !(await ctx.storage.getUrl(id)))
      throw new ConvexError('This portrait belongs to another account or has expired.');
    await ctx.db.patch(upload._id, { status: 'active', updatedAt: Date.now() });
  }
  if (previous && previous !== requested) {
    const oldId = previous as Id<'_storage'>;
    if (oldId) {
      const row = await ctx.db
        .query('profilePortraitUploads')
        .withIndex('byStorage', (q) => q.eq('storageId', oldId))
        .unique();
      if (row?.tokenIdentifier === token) {
        const oldUrl = await ctx.storage.getUrl(oldId);
        if (oldUrl) {
          const [post, reply] = await Promise.all([
            ctx.db.query('forumPosts')
              .withIndex('byAuthor', (q) => q.eq('authorToken', token))
              .filter((q) => q.eq(q.field('portraitUrl'), oldUrl)).first(),
            ctx.db.query('forumReplies')
              .withIndex('byAuthor', (q) => q.eq('authorToken', token))
              .filter((q) => q.eq(q.field('portraitUrl'), oldUrl)).first(),
          ]);
          // Forum portraits are historical snapshots, including moderated rows.
          // Keep ownership so account deletion can still remove the upload.
          if (post || reply) return;
        }
        await ctx.storage.delete(oldId);
        await ctx.db.delete(row._id);
      }
    }
  }
}
