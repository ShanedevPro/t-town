import { paginationOptsValidator } from 'convex/server';
import { ConvexError, v } from 'convex/values';
import type { Id } from './_generated/dataModel';
import {
  mutation,
  query,
  type DatabaseReader,
  type MutationCtx,
  type QueryCtx,
} from './_generated/server';
import { classifyVerifiedEmail } from './campus/entry';
import { publicRegistry } from './schoolRegistry/access';
import { validateTtownProductionEnv } from './campus/env';
import { campusIdentityArgValidators, requireAdminActor } from './campus/identity';
import { readBetaSettings } from './campus/invites';
import {
  WAITLIST_PRIVACY_VERSION,
  canSubmitWaitlist,
  findWaitlistSchoolByName,
  isTsinghuaEmail,
  isWaitlistIntakeOpen,
  nextWaitlistRateWindow,
  normalizeAdminWaitlistNote,
  normalizeAdminWaitlistSchoolName,
  recognizeWaitlistSchool,
  sanitizeWaitlistRecordForOwner,
  validateWaitlistSubmission,
} from './campus/waitlist';

const waitlistStatusValidator = v.union(
  v.literal('requested'),
  v.literal('waitlisted'),
  v.literal('completed'),
  v.literal('withdrawn'),
);

const schoolVerificationValidator = v.union(
  v.literal('recognized'),
  v.literal('pending'),
  v.literal('verified'),
);

// The waitlist form is self-service, so identity always comes from the real
// authentication context. Simulated or client-supplied identities are rejected
// even in development, and no argument can select another account's record.
async function requireWaitlistActor(ctx: Pick<QueryCtx | MutationCtx, 'auth'>) {
  validateTtownProductionEnv();
  const identity = await ctx.auth.getUserIdentity();
  if (!identity?.tokenIdentifier || !identity.emailVerified || !identity.email) {
    throw new ConvexError('Sign in with a verified email to use the waitlist.');
  }
  return {
    tokenIdentifier: identity.tokenIdentifier,
    verifiedEmail: identity.email.trim().toLowerCase(),
  };
}

type WaitlistActor = Awaited<ReturnType<typeof requireWaitlistActor>>;

// Account ownership comes from the immutable server token. A verified email change
// reuses this record and its rate window instead of creating another active row.
async function findOwnWaitlistRecord(db: DatabaseReader, actor: WaitlistActor) {
  return await db
    .query('campusRequests')
    .withIndex('byTokenIdentifier', (q) => q.eq('tokenIdentifier', actor.tokenIdentifier))
    .order('asc')
    .first();
}

async function requireOwnWaitlistRecord(ctx: MutationCtx, id: Id<'campusRequests'>) {
  const record = await ctx.db.get(id);
  if (!record) throw new ConvexError('Waitlist record not found.');
  return record;
}

async function assertNoWaitlistEmailConflict(db: DatabaseReader, actor: WaitlistActor) {
  const rows = await db
    .query('campusRequests')
    .withIndex('byVerifiedEmail', (q) => q.eq('verifiedEmail', actor.verifiedEmail))
    .collect();
  if (rows.some((row) => row.tokenIdentifier !== actor.tokenIdentifier)) {
    // Generic on purpose: never confirm which other account holds this email.
    throw new ConvexError('Unable to process this application. Please contact support.');
  }
}

export const getMy = query({
  args: {},
  handler: async (ctx) => {
    const actor = await requireWaitlistActor(ctx);
    const registry = await publicRegistry(ctx.db);
    const [settings, record] = await Promise.all([
      readBetaSettings(ctx.db),
      findOwnWaitlistRecord(ctx.db, actor),
    ]);
    const supportedCampusEmail = isTsinghuaEmail(actor.verifiedEmail, registry);
    return {
      email: actor.verifiedEmail,
      canApply: canSubmitWaitlist({
        intakeOpen: isWaitlistIntakeOpen(settings, actor.verifiedEmail),
        supportedCampusEmail,
        record,
      }),
      school: recognizeWaitlistSchool(actor.verifiedEmail, registry),
      privacyConsentVersion: WAITLIST_PRIVACY_VERSION,
      record: record
        ? sanitizeWaitlistRecordForOwner(
            record.verifiedEmail === actor.verifiedEmail
              ? record
              : {
                  ...record,
                  schoolVerification: recognizeWaitlistSchool(actor.verifiedEmail, registry)
                    ? 'recognized'
                    : 'pending',
                  schoolName:
                    recognizeWaitlistSchool(actor.verifiedEmail, registry)?.nameZh ??
                    record.schoolName,
                },
          )
        : null,
    };
  },
});

export const submit = mutation({
  args: {
    schoolName: v.string(),
    featureInterests: v.array(v.string()),
    featureInterestOther: v.optional(v.string()),
    motivation: v.optional(v.string()),
    wechatId: v.optional(v.string()),
    discoverySource: v.optional(v.string()),
    discoverySourceOther: v.optional(v.string()),
    privacyConsentVersion: v.string(),
  },
  handler: async (ctx, args) => {
    const actor = await requireWaitlistActor(ctx);
    const registry = await publicRegistry(ctx.db);
    if (isTsinghuaEmail(actor.verifiedEmail, registry)) {
      throw new ConvexError(
        'Approved school accounts enter T-Town directly and do not join the waitlist.',
      );
    }
    const [settings, existing] = await Promise.all([
      readBetaSettings(ctx.db),
      findOwnWaitlistRecord(ctx.db, actor),
    ]);
    const intakeOpen = isWaitlistIntakeOpen(settings, actor.verifiedEmail);
    if (!canSubmitWaitlist({ intakeOpen, supportedCampusEmail: false, record: existing })) {
      throw new ConvexError('The T-Town waitlist is not open right now.');
    }
    const validated = validateWaitlistSubmission(args, actor.verifiedEmail, registry);
    await assertNoWaitlistEmailConflict(ctx.db, actor);

    const now = Date.now();
    const classification = classifyVerifiedEmail(actor.verifiedEmail, registry);
    const rateWindow = nextWaitlistRateWindow(existing, now);
    // Keep a manual verification only while both the verified email and school
    // remain unchanged. A new claim must be checked again.
    const school =
      existing?.schoolVerification === 'verified' &&
      existing.verifiedEmail === actor.verifiedEmail &&
      existing.schoolName === validated.schoolName
        ? {
            homeUniversityId: existing.homeUniversityId,
            schoolName: existing.schoolName ?? validated.schoolName,
            schoolVerification: 'verified' as const,
          }
        : {
            homeUniversityId: validated.homeUniversityId,
            schoolName: validated.schoolName,
            schoolVerification: validated.schoolVerification,
          };
    const answers = {
      motivation: validated.motivation,
      featureInterests: validated.featureInterests,
      featureInterestOther: validated.featureInterestOther,
      wechatId: validated.wechatId,
      discoverySource: validated.discoverySource,
      discoverySourceOther: validated.discoverySourceOther,
      privacyConsentVersion: validated.privacyConsentVersion,
    };

    if (existing) {
      await ctx.db.patch(existing._id, {
        verifiedEmail: actor.verifiedEmail,
        verifiedEmailDomain: classification.domain || existing.verifiedEmailDomain,
        ...school,
        ...answers,
        status: existing.status === 'withdrawn' ? 'waitlisted' : existing.status,
        withdrawnAt: undefined,
        ...rateWindow,
        updatedAt: now,
      });
      return sanitizeWaitlistRecordForOwner(await requireOwnWaitlistRecord(ctx, existing._id));
    }

    const requestId = await ctx.db.insert('campusRequests', {
      tokenIdentifier: actor.tokenIdentifier,
      verifiedEmail: actor.verifiedEmail,
      verifiedEmailDomain: classification.domain,
      ...school,
      ...answers,
      status: 'waitlisted',
      ...rateWindow,
      createdAt: now,
      updatedAt: now,
    });
    return sanitizeWaitlistRecordForOwner(await requireOwnWaitlistRecord(ctx, requestId));
  },
});

export const withdraw = mutation({
  args: {},
  handler: async (ctx) => {
    const actor = await requireWaitlistActor(ctx);
    const record = await findOwnWaitlistRecord(ctx.db, actor);
    if (!record) throw new ConvexError('Waitlist record not found.');
    if (record.status === 'withdrawn') return sanitizeWaitlistRecordForOwner(record);
    const now = Date.now();
    // Withdrawal is never rate limited so an applicant can always retract data.
    await ctx.db.patch(record._id, { status: 'withdrawn', withdrawnAt: now, updatedAt: now });
    return sanitizeWaitlistRecordForOwner(await requireOwnWaitlistRecord(ctx, record._id));
  },
});

export const listForAdmin = query({
  args: {
    paginationOpts: paginationOptsValidator,
    schoolName: v.optional(v.string()),
    status: v.optional(waitlistStatusValidator),
    schoolVerification: v.optional(schoolVerificationValidator),
    ...campusIdentityArgValidators,
  },
  handler: async (ctx, args) => {
    // An explicit admin actor only. Waitlist rows are cross-school by nature, so
    // the applicant's campus is never used to scope the reviewer.
    await requireAdminActor(ctx, args);
    const schoolName = args.schoolName?.trim();
    let filtered = ctx.db.query('campusRequests');
    if (args.status !== undefined) {
      filtered = filtered.filter((q) => q.eq(q.field('status'), args.status!));
    }
    if (args.schoolVerification !== undefined) {
      filtered = filtered.filter((q) =>
        args.schoolVerification === 'pending'
          ? q.or(
              q.eq(q.field('schoolVerification'), 'pending'),
              q.eq(q.field('schoolVerification'), undefined),
            )
          : q.eq(q.field('schoolVerification'), args.schoolVerification!),
      );
    }
    if (schoolName) {
      filtered = filtered.filter((q) => q.eq(q.field('schoolName'), schoolName));
    }
    return await filtered.order('desc').paginate(args.paginationOpts);
  },
});

export const reviewSchool = mutation({
  args: {
    requestId: v.id('campusRequests'),
    schoolVerification: v.union(v.literal('pending'), v.literal('verified')),
    schoolName: v.optional(v.string()),
    internalNote: v.optional(v.string()),
    ...campusIdentityArgValidators,
  },
  handler: async (ctx, args) => {
    const admin = await requireAdminActor(ctx, args);
    const record = await ctx.db.get(args.requestId);
    if (!record) throw new ConvexError('Waitlist record not found.');
    if (record.status === 'withdrawn') {
      throw new ConvexError('A withdrawn waitlist record cannot be reviewed.');
    }

    const submittedName = normalizeAdminWaitlistSchoolName(args.schoolName);
    const registry = await publicRegistry(ctx.db);
    const domainSchool = recognizeWaitlistSchool(record.verifiedEmail, registry);
    const schoolName = domainSchool?.nameZh ?? submittedName ?? record.schoolName;
    const schoolVerification = domainSchool ? ('recognized' as const) : args.schoolVerification;
    if (args.schoolVerification === 'verified' && !schoolName) {
      throw new ConvexError('A verified school needs a school name.');
    }
    // Verification may correct the school, but it never invents one: an unknown
    // record only gains a home university when the name matches the registry.
    const recognized = findWaitlistSchoolByName(schoolName, registry);
    const homeUniversityId =
      domainSchool?.id ??
      (args.schoolVerification === 'verified'
        ? (recognized?.id ?? record.homeUniversityId)
        : record.homeUniversityId);
    const internalNote = normalizeAdminWaitlistNote(args.internalNote);
    const now = Date.now();
    await ctx.db.patch(record._id, {
      ...(schoolName ? { schoolName } : {}),
      schoolVerification,
      homeUniversityId,
      internalNote,
      reviewedBy: admin.tokenIdentifier,
      reviewedAt: now,
      updatedAt: now,
    });
    await ctx.db.insert('campusAdminAuditLogs', {
      universityId: admin.universityId,
      adminTokenIdentifier: admin.tokenIdentifier,
      adminEmail: admin.verifiedEmail,
      action: `review_waitlist_school:${schoolVerification}`,
      targetTable: 'campusRequests',
      targetId: record._id,
      reason: internalNote,
      createdAt: now,
    });
    return await requireOwnWaitlistRecord(ctx, record._id);
  },
});
