import { v } from 'convex/values';
import { internalQuery } from './_generated/server';
import { tokenIdentifierForClerkUserId } from './campus/accountDeletion';
import { accountAccess } from './schoolRegistry/access';
import { townProfile } from './schoolRegistry/town';
import { parseAdminEmails } from './campus/identity';
import type { DirectoryUser } from './campus/adminUsers';

export const identityValidator = v.object({
  id: v.string(),
  name: v.string(),
  email: v.string(),
  verified: v.boolean(),
  createdAt: v.number(),
  lastSignInAt: v.union(v.number(), v.null()),
});

export const enrich = internalQuery({
  args: { universityId: v.string(), users: v.array(identityValidator) },
  handler: async (ctx, args): Promise<DirectoryUser[]> => {
    if (args.users.length > 20) throw new Error('Directory page is too large.');
    return Promise.all(
      args.users.map(async (user) => {
        const tokenIdentifier = tokenIdentifierForClerkUserId(user.id);
        const profile = await townProfile(ctx.db, tokenIdentifier);
        const application = await ctx.db
          .query('campusBetaApplications')
          .withIndex('byApplicantTokenIdentifier', (q) =>
            q.eq('applicantTokenIdentifier', tokenIdentifier),
          )
          .order('desc')
          .first();
        const admission = await accountAccess(ctx.db, tokenIdentifier, user.email);
        const [registration, deletion] = await Promise.all([
          ctx.db.query('townRegistrations').withIndex('byAccount', q => q.eq('tokenIdentifier', tokenIdentifier)).unique(),
          ctx.db.query('campusAccountDeletionJobs').withIndex('byTokenIdentifier', q => q.eq('tokenIdentifier', tokenIdentifier)).first(),
        ]);
        const admin =
          user.verified && parseAdminEmails(process.env.TTOWN_ADMIN_EMAILS).includes(user.email);
        let status: DirectoryUser['betaAccess'];
        if (deletion && ['processing', 'failed'].includes(deletion.status)) status = 'deleting';
        else if (admission.revoked) status = 'revoked';
        else if (admin) status = 'not_required';
        else if (!user.verified) status = 'unverified';
        else if (admission.admitted) status = 'active';
        else if (admission.classification.status !== 'supported') status = 'unapproved';
        else if (registration?.verifiedEmail !== user.email) status = 'unregistered';
        else status = registration.codeGrant ? 'activated' : 'waiting';
        return {
          ...user,
          nickname: profile?.nickname ?? null,
          profileComplete: Boolean(profile),
          applicationStatus: application?.status ?? null,
          betaAccess: status,
        };
      }),
    );
  },
});
