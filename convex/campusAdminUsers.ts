'use node';

import { createClerkClient } from '@clerk/backend';
import { ConvexError, v } from 'convex/values';
import { action } from './_generated/server';
import { api, internal } from './_generated/api';
import { campusIdentityArgValidators, requireAdminActor } from './campus/identity';
import { projectCampusUser, readDirectoryPage, decodeDirectoryCursor } from './campus/adminUsers';
import type { DirectoryUser } from './campus/adminUsers';

function directoryClient() {
  const secretKey = process.env.CLERK_SECRET_KEY;
  if (!secretKey) throw new ConvexError('CLERK_DIRECTORY_NOT_CONFIGURED');
  return createClerkClient({ secretKey });
}

export const list = action({
  args: {
    search: v.optional(v.string()),
    cursor: v.optional(v.string()),
    ...campusIdentityArgValidators,
  },
  handler: async (ctx, args): Promise<{ items: DirectoryUser[]; nextCursor: string | null }> => {
    const admin = await requireAdminActor(ctx, args);
    const search = args.search?.trim() || undefined;
    if ((search?.length ?? 0) > 120) throw new ConvexError('Directory search is too long.');
    try {
      decodeDirectoryCursor(args.cursor);
    } catch {
      throw new ConvexError('Invalid directory cursor.');
    }
    const registry = await ctx.runQuery(api.schoolRegistry.publicSnapshot, {});
    const clerk = directoryClient();
    let page;
    try {
      page = await readDirectoryPage(
        (offset, limit) =>
          clerk.users.getUserList({ query: search, offset, limit, orderBy: '+created_at' }),
        admin.universityId,
        args.cursor,
        registry,
      );
    } catch {
      throw new ConvexError('CLERK_DIRECTORY_UNAVAILABLE');
    }
    const items = await ctx.runQuery(internal.campusAdminUserData.enrich, {
      universityId: admin.universityId,
      users: page.items,
    });
    return { items, nextCursor: page.nextCursor };
  },
});

export const get = action({
  args: { userId: v.string(), ...campusIdentityArgValidators },
  handler: async (ctx, args): Promise<DirectoryUser | null> => {
    const admin = await requireAdminActor(ctx, args);
    if (!/^user_[A-Za-z0-9]{1,195}$/.test(args.userId))
      throw new ConvexError('Invalid user identifier.');
    const registry = await ctx.runQuery(api.schoolRegistry.publicSnapshot, {});
    const clerk = directoryClient();
    let user;
    try {
      user = await clerk.users.getUser(args.userId);
    } catch (error) {
      if (typeof error === 'object' && error && 'status' in error && error.status === 404)
        return null;
      throw new ConvexError('CLERK_DIRECTORY_UNAVAILABLE');
    }
    const projected = projectCampusUser(user, admin.universityId, registry);
    if (!projected) return null;
    const users = await ctx.runQuery(internal.campusAdminUserData.enrich, {
      universityId: admin.universityId,
      users: [projected],
    });
    return users[0] ?? null;
  },
});
