import { ConvexError } from 'convex/values';
import type { DatabaseReader } from '../_generated/server';
export async function requireBetaGrant(ctx: { db: DatabaseReader }, token: string, email: string) {
  const row = await ctx.db
    .query('townRegistrations')
    .withIndex('byAccount', (q) => q.eq('tokenIdentifier', token))
    .unique();
  if (!row || row.verifiedEmail !== email || !row.codeGrant || row.accessStatus !== 'unlocked')
    throw new ConvexError('Unlock T-Town before creating your character.');
  return row;
}
