import { paginationOptsValidator } from 'convex/server';
import { cancelInviteEmail } from './campus/inviteEmail';
import { ConvexError, v } from 'convex/values';
import { internalQuery, mutation, query } from './_generated/server';
import { classifyRegistryEmail, publicRegistry } from './schoolRegistry/access';
import { classifyVerifiedEmail } from './campus/entry';
import { isProtectedDeploymentEnv } from './campus/env';
import { requireAdminActor, requireAdminUniversityScope } from './campus/identity';
import {
  assertInviteCapacity,
  isUnactivatedInviteExpired,
  normalizeInviteEmail,
  readBetaSettings,
  readCampusInviteAccess,
  type CampusInviteAccess,
} from './campus/invites';

const identityArgs = {
  simulatedEmail: v.optional(v.string()),
  tokenIdentifier: v.optional(v.string()),
};

export const resolveInviteAccessInternal = internalQuery({
  args: { email: v.string(), universityId: v.string(), tokenIdentifier: v.string() },
  handler: async (ctx, args): Promise<CampusInviteAccess> => {
    if (!isProtectedDeploymentEnv()) {
      return { allowed: true, status: 'not_required' };
    }
    return await readCampusInviteAccess(
      ctx.db,
      args.email,
      args.universityId,
      args.tokenIdentifier,
    );
  },
});

// Public pre-authentication check. It never looks up existing accounts or
// waitlist rows, so it cannot be used to enumerate registered emails.
export const checkRegistrationEligibility = query({
  args: { email: v.string() },
  handler: async (ctx, args) => {
    const classification = await classifyRegistryEmail(ctx.db, args.email);
    return {
      eligible: classification.status === 'supported',
      campusId: classification.campusId,
      destination: classification.status === 'supported' ? ('town' as const) : ('closed' as const),
    };
  },
});

export const importInvites = mutation({
  args: {
    emails: v.array(v.string()),
    ...identityArgs,
  },
  handler: async (ctx, args) => {
    const admin = await requireAdminActor(ctx, args);
    const normalizedEmails = [...new Set(args.emails.map(normalizeInviteEmail).filter(Boolean))];
    if (normalizedEmails.length === 0 || normalizedEmails.length > 100) {
      throw new ConvexError('Import between 1 and 100 invite emails at a time.');
    }

    const registry = await publicRegistry(ctx.db);
    const classified = normalizedEmails.map((email) => ({
      email,
      classification: classifyVerifiedEmail(email, registry),
    }));
    const invalid = classified.filter(
      ({ classification }) => classification.status !== 'supported' || !classification.campusId,
    );
    if (invalid.length > 0) {
      throw new ConvexError(`Unsupported school email: ${invalid[0].email}`);
    }
    if (classified.some(({ classification }) => classification.campusId !== admin.universityId)) {
      throw new ConvexError('Admin access is limited to your campus.');
    }

    const now = Date.now();
    const settings = await readBetaSettings(ctx.db);
    let created = 0;
    let restored = 0;
    let unchanged = 0;
    for (const { email, classification } of classified) {
      const existing = await ctx.db
        .query('campusBetaInvites')
        .withIndex('byEmail', (q) => q.eq('email', email))
        .unique();
      if (existing) {
        if (
          existing.status === 'revoked' ||
          existing.status === 'expired' ||
          isUnactivatedInviteExpired(existing, now)
        ) {
          await assertInviteCapacity(ctx.db, classification.campusId!, 1, now);
          await cancelInviteEmail(ctx, existing);
          await ctx.db.patch(existing._id, {
            universityId: classification.campusId!,
            status: 'invited',
            tokenIdentifier: undefined,
            applicationId: undefined,
            emailGeneration: (existing.emailGeneration ?? 0) + 1,
            emailQueuedGeneration: undefined,
            invitedBy: admin.tokenIdentifier,
            cohort: settings.currentCohort,
            expiresAt: now + settings.inviteTtlDays * 24 * 60 * 60 * 1000,
            sentAt: undefined,
            expiredAt: undefined,
            revokedBy: undefined,
            revokedAt: undefined,
            usedAt: undefined,
            updatedAt: now,
          });
          restored += 1;
        } else {
          unchanged += 1;
        }
        continue;
      }
      await assertInviteCapacity(ctx.db, classification.campusId!, 1, now);
      await ctx.db.insert('campusBetaInvites', {
        email,
        universityId: classification.campusId!,
        status: 'invited',
        invitedBy: admin.tokenIdentifier,
        cohort: settings.currentCohort,
        expiresAt: now + settings.inviteTtlDays * 24 * 60 * 60 * 1000,
        createdAt: now,
        updatedAt: now,
      });
      created += 1;
    }

    await ctx.db.insert('campusAdminAuditLogs', {
      universityId: admin.universityId,
      adminTokenIdentifier: admin.tokenIdentifier,
      adminEmail: admin.verifiedEmail,
      action: 'import_beta_invites',
      targetTable: 'campusBetaInvites',
      targetId: `batch:${now}`,
      reason: `${created} created, ${restored} restored, ${unchanged} unchanged`,
      createdAt: now,
    });
    return { created, restored, unchanged, total: normalizedEmails.length };
  },
});

export const revokeInvite = mutation({
  args: { email: v.string(), ...identityArgs },
  handler: async (ctx, args) => {
    const admin = await requireAdminActor(ctx, args);
    const email = normalizeInviteEmail(args.email);
    const invite = await ctx.db
      .query('campusBetaInvites')
      .withIndex('byEmail', (q) => q.eq('email', email))
      .unique();
    if (!invite || invite.universityId !== admin.universityId) {
      return { revoked: false };
    }
    if (invite.status === 'revoked') {
      return { revoked: false };
    }
    await cancelInviteEmail(ctx, invite);
    const now = Date.now();
    await ctx.db.patch(invite._id, {
      status: 'revoked',
      tokenIdentifier: undefined,
      revokedBy: admin.tokenIdentifier,
      revokedAt: now,
      updatedAt: now,
    });
    await ctx.db.insert('campusAdminAuditLogs', {
      universityId: admin.universityId,
      adminTokenIdentifier: admin.tokenIdentifier,
      adminEmail: admin.verifiedEmail,
      action: 'revoke_beta_invite',
      targetTable: 'campusBetaInvites',
      targetId: String(invite._id),
      createdAt: now,
    });
    return { revoked: true };
  },
});

export const listInvites = query({
  args: {
    universityId: v.optional(v.string()),
    status: v.optional(
      v.union(v.literal('invited'), v.literal('used'), v.literal('expired'), v.literal('revoked')),
    ),
    paginationOpts: paginationOptsValidator,
    ...identityArgs,
  },
  handler: async (ctx, args) => {
    const admin = await requireAdminActor(ctx, args);
    const universityId = requireAdminUniversityScope(admin, args.universityId);
    if (args.status) {
      return await ctx.db
        .query('campusBetaInvites')
        .withIndex('byUniversityStatus', (q) =>
          q.eq('universityId', universityId).eq('status', args.status!),
        )
        .order('desc')
        .paginate(args.paginationOpts);
    }
    return await ctx.db
      .query('campusBetaInvites')
      .withIndex('byUniversity', (q) => q.eq('universityId', universityId))
      .order('desc')
      .paginate(args.paginationOpts);
  },
});
