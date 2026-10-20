import { paginationOptsValidator, type PaginationResult, type Query } from 'convex/server';
import { ConvexError, v } from 'convex/values';
import { cancelInviteEmail, enqueueInviteEmail } from './campus/inviteEmail';
import type { DataModel, Doc, Id } from './_generated/dataModel';
import {
  internalMutation,
  mutation,
  query,
  type DatabaseReader,
  type MutationCtx,
} from './_generated/server';
import {
  BETA_APPLICATION_RATE_LIMIT,
  BETA_APPLICATION_RATE_WINDOW_MS,
  BETA_RATE_LIMIT_RETENTION_MS,
  BETA_SETTINGS_KEY,
  BETA_PRIVACY_CONSENT_VERSION,
  assertBetaApplicationReviewTransition,
  isAcceptedBetaPrivacyVersion,
  isSupportedBetaPrivacyVersion,
  validateBetaApplication,
  validateBetaSettings,
  type BetaApplicationInput,
} from './campus/betaApplications';
import {
  requireAdminActor,
  requireAdminUniversityScope,
  requireCampusActor,
} from './campus/identity';
import {
  assertInviteCapacity,
  isUnactivatedInviteExpired,
  readActiveInviteCounts,
  readBetaSettings,
} from './campus/invites';

const identityArgs = {
  simulatedEmail: v.optional(v.string()),
  tokenIdentifier: v.optional(v.string()),
};

const betaApplicationArgs = {
  email: v.string(),
  departmentStage: v.optional(v.string()),
  motivation: v.string(),
  featureInterests: v.array(v.string()),
  wechatId: v.optional(v.string()),
  participationIntent: v.optional(v.union(v.literal('yes'), v.literal('unsure'))),
  availability: v.optional(v.string()),
  feedbackCommitment: v.optional(v.boolean()),
  discoverySource: v.optional(v.string()),
  discoverySourceOther: v.optional(v.string()),
  featureInterestOther: v.optional(v.string()),
  privacyConsentVersion: v.string(),
  website: v.optional(v.string()),
};

const authenticatedBetaApplicationArgs = {
  departmentStage: v.optional(v.string()),
  motivation: v.string(),
  featureInterests: v.array(v.string()),
  wechatId: v.optional(v.string()),
  participationIntent: v.optional(v.union(v.literal('yes'), v.literal('unsure'))),
  availability: v.optional(v.string()),
  feedbackCommitment: v.optional(v.boolean()),
  discoverySource: v.optional(v.string()),
  discoverySourceOther: v.optional(v.string()),
  featureInterestOther: v.optional(v.string()),
  privacyConsentVersion: v.string(),
  website: v.optional(v.string()),
};

const applicationStatusValidator = v.union(
  v.literal('submitted'),
  v.literal('shortlisted'),
  v.literal('approved'),
  v.literal('not_selected'),
  v.literal('withdrawn'),
);

const applicationReviewStatusValidator = v.union(
  v.literal('shortlisted'),
  v.literal('not_selected'),
  v.literal('withdrawn'),
);

// The sign-up screen needs only the admission mode before authentication.
// Keep application settings and applicant data behind their existing guards.
export const getRegistrationMode = query({
  args: {},
  handler: async (ctx) => {
    const settings = await readBetaSettings(ctx.db);
    return {
      applicationRequired: settings.applicationRequired,
      waitlistOpen: settings.waitlistOpen,
    };
  },
});

export const getPublicSettings = query({
  args: identityArgs,
  handler: async (ctx, args) => {
    await requireCampusActor(ctx, args);
    const settings = await readBetaSettings(ctx.db);
    return {
      applicationsOpen: settings.applicationsOpen,
      applicationRequired: settings.applicationRequired,
      currentCohort: settings.currentCohort,
      privacyConsentVersion: isSupportedBetaPrivacyVersion(settings.privacyConsentVersion)
        ? BETA_PRIVACY_CONSENT_VERSION
        : settings.privacyConsentVersion,
      supportedUniversities: ['thu_town'],
    };
  },
});

export const getMyApplicationStatus = query({
  args: identityArgs,
  handler: async (ctx, args) => {
    const actor = await requireCampusActor(ctx, args);
    const application = await findLatestApplicationForActor(ctx.db, actor.tokenIdentifier);
    if (!application) return null;
    return {
      receiptId: application._id,
      status: application.status,
      cohort: application.cohort,
      createdAt: application.createdAt,
      updatedAt: application.updatedAt,
    };
  },
});

export const submitAuthenticatedApplication = mutation({
  args: {
    ...authenticatedBetaApplicationArgs,
    ...identityArgs,
  },
  handler: async (ctx, args) => {
    const actor = await requireCampusActor(ctx, args);
    const existing = await findLatestApplicationForActor(ctx.db, actor.tokenIdentifier);
    if (existing) {
      return {
        accepted: true as const,
        receiptId: existing._id,
        status: existing.status,
        alreadySubmitted: true as const,
      };
    }
    const result = await insertApplication(
      ctx,
      {
        email: actor.verifiedEmail,
        departmentStage: args.departmentStage,
        motivation: args.motivation,
        wechatId: args.wechatId,
        participationIntent: args.participationIntent,
        featureInterests: args.featureInterests,
        availability: args.availability,
        feedbackCommitment: args.feedbackCommitment,
        discoverySource: args.discoverySource,
        discoverySourceOther: args.discoverySourceOther,
        featureInterestOther: args.featureInterestOther,
        privacyConsentVersion: args.privacyConsentVersion,
        website: args.website,
      },
      actor.tokenIdentifier,
    );
    return { ...result, status: 'submitted' as const, alreadySubmitted: false as const };
  },
});

export const submitApplicationInternal = internalMutation({
  args: {
    input: v.object(betaApplicationArgs),
    rateLimitKeyHash: v.string(),
  },
  handler: async (ctx, args) => submitApplication(ctx, args.input, args.rateLimitKeyHash),
});

export const listApplications = query({
  args: {
    universityId: v.optional(v.string()),
    status: v.optional(applicationStatusValidator),
    cohort: v.optional(v.string()),
    submittedAfter: v.optional(v.number()),
    submittedBefore: v.optional(v.number()),
    paginationOpts: paginationOptsValidator,
    ...identityArgs,
  },
  handler: async (ctx, args) => {
    const admin = await requireAdminActor(ctx, args);
    const universityId = requireAdminUniversityScope(admin, args.universityId);
    const { status, cohort, paginationOpts } = args;
    const timeRange = validateApplicationTimeRange(args.submittedAfter, args.submittedBefore);
    if (cohort && universityId && status) {
      const applicationQuery = ctx.db
        .query('campusBetaApplications')
        .withIndex('byCohortUniversityStatus', (q) =>
          q.eq('cohort', cohort).eq('universityId', universityId).eq('status', status),
        );
      return sanitizeApplicationPage(
        await filterApplicationTimeRange(applicationQuery, timeRange)
          .order('desc')
          .paginate(paginationOpts),
      );
    }
    if (cohort && universityId) {
      const applicationQuery = ctx.db
        .query('campusBetaApplications')
        .withIndex('byCohortUniversity', (q) =>
          q.eq('cohort', cohort).eq('universityId', universityId),
        );
      return sanitizeApplicationPage(
        await filterApplicationTimeRange(applicationQuery, timeRange)
          .order('desc')
          .paginate(paginationOpts),
      );
    }
    if (cohort && status) {
      const applicationQuery = ctx.db
        .query('campusBetaApplications')
        .withIndex('byCohortStatus', (q) => q.eq('cohort', cohort).eq('status', status));
      return sanitizeApplicationPage(
        await filterApplicationTimeRange(applicationQuery, timeRange)
          .order('desc')
          .paginate(paginationOpts),
      );
    }
    if (cohort) {
      const applicationQuery = ctx.db
        .query('campusBetaApplications')
        .withIndex('byCohort', (q) => q.eq('cohort', cohort));
      return sanitizeApplicationPage(
        await filterApplicationTimeRange(applicationQuery, timeRange)
          .order('desc')
          .paginate(paginationOpts),
      );
    }
    if (universityId && status) {
      const applicationQuery = ctx.db
        .query('campusBetaApplications')
        .withIndex('byUniversityStatus', (q) =>
          q.eq('universityId', universityId).eq('status', status),
        );
      return sanitizeApplicationPage(
        await filterApplicationTimeRange(applicationQuery, timeRange)
          .order('desc')
          .paginate(paginationOpts),
      );
    }
    if (universityId) {
      const applicationQuery = ctx.db
        .query('campusBetaApplications')
        .withIndex('byUniversity', (q) => q.eq('universityId', universityId));
      return sanitizeApplicationPage(
        await filterApplicationTimeRange(applicationQuery, timeRange)
          .order('desc')
          .paginate(paginationOpts),
      );
    }
    if (status) {
      const applicationQuery = ctx.db
        .query('campusBetaApplications')
        .withIndex('byStatus', (q) => q.eq('status', status));
      return sanitizeApplicationPage(
        await filterApplicationTimeRange(applicationQuery, timeRange)
          .order('desc')
          .paginate(paginationOpts),
      );
    }
    return sanitizeApplicationPage(
      await filterApplicationTimeRange(ctx.db.query('campusBetaApplications'), timeRange)
        .order('desc')
        .paginate(paginationOpts),
    );
  },
});

export const getSettings = query({
  args: identityArgs,
  handler: async (ctx, args) => {
    await requireAdminActor(ctx, args);
    const [settings, counts] = await Promise.all([
      readBetaSettings(ctx.db),
      readActiveInviteCounts(ctx.db),
    ]);
    return { ...settings, activeCounts: counts };
  },
});

export const updateSettings = mutation({
  args: {
    applicationsOpen: v.boolean(),
    applicationRequired: v.optional(v.boolean()),
    invitationLimitEnabled: v.optional(v.boolean()),
    waitlistOpen: v.optional(v.boolean()),
    currentCohort: v.string(),
    totalCapacity: v.number(),
    thuCapacity: v.number(),
    pkuCapacity: v.number(),
    inviteTtlDays: v.number(),
    privacyConsentVersion: v.string(),
    ...identityArgs,
  },
  handler: async (ctx, args) => {
    const admin = await requireAdminActor(ctx, args);
    const currentSettings = await readBetaSettings(ctx.db);
    const settings = validateBetaSettings({
      ...args,
      // Older admin tabs do not send the new flags; preserve the saved modes.
      applicationRequired: args.applicationRequired ?? currentSettings.applicationRequired,
      invitationLimitEnabled: args.invitationLimitEnabled ?? currentSettings.invitationLimitEnabled,
      waitlistOpen: args.waitlistOpen ?? currentSettings.waitlistOpen,
    });
    const counts = await readActiveInviteCounts(ctx.db);
    if (
      settings.invitationLimitEnabled &&
      (counts.total > settings.totalCapacity ||
        counts.thu > settings.thuCapacity ||
        counts.pku > settings.pkuCapacity)
    ) {
      throw new ConvexError('Capacity cannot be lower than the current active invitation count.');
    }
    const existing = await ctx.db
      .query('campusBetaSettings')
      .withIndex('byKey', (q) => q.eq('key', BETA_SETTINGS_KEY))
      .unique();
    const now = Date.now();
    if (existing) {
      await ctx.db.patch(existing._id, {
        ...settings,
        updatedBy: admin.tokenIdentifier,
        updatedAt: now,
      });
    } else {
      await ctx.db.insert('campusBetaSettings', {
        key: BETA_SETTINGS_KEY,
        ...settings,
        updatedBy: admin.tokenIdentifier,
        createdAt: now,
        updatedAt: now,
      });
    }
    await writeAudit(ctx, admin, 'update_beta_settings', 'campusBetaSettings', BETA_SETTINGS_KEY);
    return { ...settings, activeCounts: counts };
  },
});

export const reviewApplication = mutation({
  args: {
    applicationId: v.id('campusBetaApplications'),
    status: applicationReviewStatusValidator,
    internalNote: v.optional(v.string()),
    ...identityArgs,
  },
  handler: async (ctx, args) => {
    const admin = await requireAdminActor(ctx, args);
    const application = await requireApplicationForAdmin(ctx, args.applicationId, admin);
    assertBetaApplicationReviewTransition(application.status, args.status);
    const internalNote = optionalAdminNote(args.internalNote);
    const now = Date.now();
    await ctx.db.patch(application._id, {
      status: args.status,
      internalNote,
      reviewedBy: admin.tokenIdentifier,
      reviewedAt: now,
      updatedAt: now,
    });
    await writeAudit(
      ctx,
      admin,
      `review_beta_application:${args.status}`,
      'campusBetaApplications',
      application._id,
      internalNote,
    );
    return sanitizeApplication(await requireApplication(ctx, application._id));
  },
});

export const issueInvite = mutation({
  args: {
    applicationId: v.id('campusBetaApplications'),
    internalNote: v.optional(v.string()),
    ...identityArgs,
  },
  handler: async (ctx, args) => {
    const admin = await requireAdminActor(ctx, args);
    const application = await requireApplicationForAdmin(ctx, args.applicationId, admin);
    if (!application.applicantTokenIdentifier) {
      throw new ConvexError(
        'Only an application submitted by a verified campus account can be invited.',
      );
    }
    if (application.status === 'withdrawn') {
      throw new ConvexError('A withdrawn application cannot be invited.');
    }
    const internalNote =
      args.internalNote === undefined
        ? application.internalNote
        : optionalAdminNote(args.internalNote);
    const now = Date.now();
    const existingInvite = await ctx.db
      .query('campusBetaInvites')
      .withIndex('byEmail', (q) => q.eq('email', application.email))
      .unique();
    if (existingInvite?.status === 'used') {
      throw new ConvexError('This applicant has already joined the beta.');
    }
    if (existingInvite?.status === 'invited' && !isUnactivatedInviteExpired(existingInvite, now)) {
      if (
        existingInvite.tokenIdentifier &&
        existingInvite.tokenIdentifier !== application.applicantTokenIdentifier
      ) {
        throw new ConvexError('This school email already has an active beta invitation.');
      }
      await ctx.db.patch(existingInvite._id, {
        tokenIdentifier: application.applicantTokenIdentifier,
        applicationId: application._id,
        updatedAt: now,
      });
      await ctx.db.patch(application._id, {
        status: 'approved',
        internalNote,
        cohort: existingInvite.cohort,
        reviewedBy: admin.tokenIdentifier,
        reviewedAt: now,
        updatedAt: now,
      });
      await writeAudit(ctx, admin, 'issue_beta_invite', 'campusBetaApplications', application._id);
      return inviteResult(existingInvite, application.email);
    }

    const settings = await assertInviteCapacity(ctx.db, application.universityId, 1, now);
    const expiresAt = now + settings.inviteTtlDays * 24 * 60 * 60 * 1000;
    const emailGeneration = (existingInvite?.emailGeneration ?? 0) + 1;
    let inviteId: Id<'campusBetaInvites'>;
    if (existingInvite) {
      inviteId = existingInvite._id;
      await ctx.db.patch(existingInvite._id, {
        universityId: application.universityId,
        status: 'invited',
        tokenIdentifier: application.applicantTokenIdentifier,
        invitedBy: admin.tokenIdentifier,
        applicationId: application._id,
        cohort: settings.currentCohort,
        expiresAt,
        sentAt: undefined,
        emailGeneration,
        expiredAt: undefined,
        revokedBy: undefined,
        revokedAt: undefined,
        usedAt: undefined,
        updatedAt: now,
      });
    } else {
      inviteId = await ctx.db.insert('campusBetaInvites', {
        email: application.email,
        universityId: application.universityId,
        status: 'invited',
        tokenIdentifier: application.applicantTokenIdentifier,
        invitedBy: admin.tokenIdentifier,
        applicationId: application._id,
        cohort: settings.currentCohort,
        expiresAt,
        createdAt: now,
        emailGeneration,
        updatedAt: now,
      });
    }
    await ctx.db.patch(application._id, {
      status: 'approved',
      internalNote,
      cohort: settings.currentCohort,
      reviewedBy: admin.tokenIdentifier,
      reviewedAt: now,
      updatedAt: now,
    });
    await writeAudit(ctx, admin, 'issue_beta_invite', 'campusBetaApplications', application._id);
    const issuedInvite = await ctx.db.get(inviteId);
    if (issuedInvite) await enqueueInviteEmail(ctx, issuedInvite);
    return inviteResult({ _id: inviteId, expiresAt }, application.email);
  },
});

export const markInviteSent = mutation({
  args: { email: v.string(), ...identityArgs },
  handler: async (ctx, args) => {
    const admin = await requireAdminActor(ctx, args);
    const invite = await requireInviteForAdmin(ctx, args.email, admin);
    if (invite.status !== 'invited' || isUnactivatedInviteExpired(invite)) {
      throw new ConvexError('Only an active invitation can be marked as sent.');
    }
    if (
      invite.emailQueuedGeneration !== undefined &&
      invite.emailQueuedGeneration === invite.emailGeneration
    ) {
      throw new ConvexError('Automatic invitation delivery is tracked separately.');
    }
    const now = Date.now();
    await ctx.db.patch(invite._id, { sentAt: now, updatedAt: now });
    await writeAudit(ctx, admin, 'mark_beta_invite_sent', 'campusBetaInvites', invite._id);
    return { sentAt: now };
  },
});

export const extendInvite = mutation({
  args: { email: v.string(), days: v.number(), ...identityArgs },
  handler: async (ctx, args) => {
    const admin = await requireAdminActor(ctx, args);
    if (!Number.isInteger(args.days) || args.days < 1 || args.days > 90) {
      throw new ConvexError('Extension must be between 1 and 90 days.');
    }
    const invite = await requireInviteForAdmin(ctx, args.email, admin);
    if (invite.status === 'used' || invite.status === 'revoked') {
      throw new ConvexError('This invitation cannot be extended.');
    }
    const now = Date.now();
    if (invite.status === 'expired' || isUnactivatedInviteExpired(invite, now)) {
      await assertInviteCapacity(ctx.db, invite.universityId, 1, now);
    }
    const expiresAt = Math.max(invite.expiresAt ?? now, now) + args.days * 24 * 60 * 60 * 1000;
    await ctx.db.patch(invite._id, {
      status: 'invited',
      expiresAt,
      expiredAt: undefined,
      updatedAt: now,
    });
    await writeAudit(
      ctx,
      admin,
      'extend_beta_invite',
      'campusBetaInvites',
      invite._id,
      `${args.days} days`,
    );
    return { expiresAt };
  },
});

export const expireInvite = mutation({
  args: { email: v.string(), ...identityArgs },
  handler: async (ctx, args) => {
    const admin = await requireAdminActor(ctx, args);
    const invite = await requireInviteForAdmin(ctx, args.email, admin);
    if (invite.status !== 'invited') return { expired: false };
    await cancelInviteEmail(ctx, invite);
    const now = Date.now();
    await ctx.db.patch(invite._id, { status: 'expired', expiredAt: now, updatedAt: now });
    await writeAudit(ctx, admin, 'expire_beta_invite', 'campusBetaInvites', invite._id);
    return { expired: true };
  },
});

export const deleteApplication = mutation({
  args: { applicationId: v.id('campusBetaApplications'), ...identityArgs },
  handler: async (ctx, args) => {
    const admin = await requireAdminActor(ctx, args);
    const application = await requireApplicationForAdmin(ctx, args.applicationId, admin);
    const invite = await ctx.db
      .query('campusBetaInvites')
      .withIndex('byEmail', (q) => q.eq('email', application.email))
      .unique();
    if (invite?.applicationId) {
      await cancelInviteEmail(ctx, invite);
      await ctx.db.patch(invite._id, { applicationId: undefined, updatedAt: Date.now() });
    }
    await writeAudit(
      ctx,
      admin,
      'delete_beta_application',
      'campusBetaApplications',
      application._id,
      'personal data removed',
    );
    await ctx.db.delete(application._id);
    return { deleted: true, deletedCount: 1 };
  },
});

export const expireInvitesAndRateLimits = internalMutation({
  args: {},
  handler: async (ctx) => {
    const now = Date.now();
    const invited = await ctx.db
      .query('campusBetaInvites')
      .withIndex('byStatus', (q) => q.eq('status', 'invited'))
      .collect();
    let expired = 0;
    for (const invite of invited) {
      if (!isUnactivatedInviteExpired(invite, now)) continue;
      await cancelInviteEmail(ctx, invite);
      await ctx.db.patch(invite._id, {
        status: 'expired',
        expiredAt: invite.expiresAt ?? now,
        updatedAt: now,
      });
      expired += 1;
    }
    const staleRateLimits = await ctx.db
      .query('campusBetaApplicationRateLimits')
      .withIndex('byUpdatedAt', (q) => q.lt('updatedAt', now - BETA_RATE_LIMIT_RETENTION_MS))
      .collect();
    for (const row of staleRateLimits) await ctx.db.delete(row._id);
    return { expired, deletedRateLimits: staleRateLimits.length };
  },
});

async function submitApplication(
  ctx: MutationCtx,
  input: BetaApplicationInput,
  rateLimitKeyHash: string,
) {
  if (!/^[a-f0-9]{64}$/.test(rateLimitKeyHash)) {
    throw new ConvexError('Unable to accept this application.');
  }
  const settings = await readBetaSettings(ctx.db);
  if (!settings.applicationsOpen) {
    throw new ConvexError('Closed-beta applications are not open yet.');
  }
  await consumeRateLimit(ctx, rateLimitKeyHash);
  return await insertApplication(ctx, input);
}

async function insertApplication(
  ctx: MutationCtx,
  input: BetaApplicationInput,
  applicantTokenIdentifier?: string,
) {
  const settings = await readBetaSettings(ctx.db);
  if (!settings.applicationsOpen) {
    throw new ConvexError('Closed-beta applications are not open yet.');
  }
  const application = validateBetaApplication(input);
  if (
    !isAcceptedBetaPrivacyVersion(application.privacyConsentVersion, settings.privacyConsentVersion)
  ) {
    throw new ConvexError('Review and accept the current closed-beta privacy notice.');
  }
  const now = Date.now();
  const applicationId = await ctx.db.insert('campusBetaApplications', {
    ...application,
    ...(applicantTokenIdentifier ? { applicantTokenIdentifier } : {}),
    cohort: settings.currentCohort,
    status: 'submitted',
    createdAt: now,
    updatedAt: now,
  });
  return { accepted: true as const, receiptId: applicationId };
}

async function findLatestApplicationForActor(db: DatabaseReader, tokenIdentifier: string) {
  return await db
    .query('campusBetaApplications')
    .withIndex('byApplicantTokenIdentifier', (q) =>
      q.eq('applicantTokenIdentifier', tokenIdentifier),
    )
    .order('desc')
    .first();
}

function sanitizeApplicationPage(result: PaginationResult<Doc<'campusBetaApplications'>>) {
  return {
    ...result,
    page: result.page.map(sanitizeApplication),
  };
}

function sanitizeApplication({
  applicantTokenIdentifier,
  ...application
}: Doc<'campusBetaApplications'>) {
  return {
    ...application,
    identityVerified: Boolean(applicantTokenIdentifier),
  };
}

async function consumeRateLimit(ctx: MutationCtx, keyHash: string) {
  const now = Date.now();
  const existing = await ctx.db
    .query('campusBetaApplicationRateLimits')
    .withIndex('byKeyHash', (q) => q.eq('keyHash', keyHash))
    .unique();
  if (!existing) {
    await ctx.db.insert('campusBetaApplicationRateLimits', {
      keyHash,
      windowStartedAt: now,
      count: 1,
      updatedAt: now,
    });
    return;
  }
  if (existing.windowStartedAt <= now - BETA_APPLICATION_RATE_WINDOW_MS) {
    await ctx.db.patch(existing._id, { windowStartedAt: now, count: 1, updatedAt: now });
    return;
  }
  if (existing.count >= BETA_APPLICATION_RATE_LIMIT) {
    throw new ConvexError('Too many applications were submitted. Please try again later.');
  }
  await ctx.db.patch(existing._id, { count: existing.count + 1, updatedAt: now });
}

async function requireApplication(ctx: MutationCtx, applicationId: Id<'campusBetaApplications'>) {
  const application = await ctx.db.get(applicationId);
  if (!application) throw new ConvexError('Beta application not found.');
  return application;
}

async function requireApplicationForAdmin(
  ctx: MutationCtx,
  applicationId: Id<'campusBetaApplications'>,
  admin: { universityId: string },
) {
  const application = await ctx.db.get(applicationId);
  if (!application || application.universityId !== admin.universityId) {
    throw new ConvexError('Beta application not found.');
  }
  return application;
}

async function requireInviteForAdmin(
  ctx: MutationCtx,
  email: string,
  admin: { universityId: string },
) {
  const normalizedEmail = email.trim().toLowerCase();
  const invite = await ctx.db
    .query('campusBetaInvites')
    .withIndex('byEmail', (q) => q.eq('email', normalizedEmail))
    .unique();
  if (!invite || invite.universityId !== admin.universityId) {
    throw new ConvexError('Beta invitation not found.');
  }
  return invite;
}

function optionalAdminNote(note: string | undefined) {
  if (!note?.trim()) return undefined;
  const normalized = note.trim();
  if (normalized.length > 500) throw new ConvexError('Internal note is too long.');
  return normalized;
}

function validateApplicationTimeRange(after: number | undefined, before: number | undefined) {
  for (const value of [after, before]) {
    if (value !== undefined && (!Number.isSafeInteger(value) || value < 0)) {
      throw new ConvexError('Application time filters must be valid timestamps.');
    }
  }
  if (after !== undefined && before !== undefined && after > before) {
    throw new ConvexError('Application time filter start must not be after its end.');
  }
  return { after, before };
}

function filterApplicationTimeRange(
  applicationQuery: Query<DataModel['campusBetaApplications']>,
  range: { after?: number; before?: number },
) {
  let filtered = applicationQuery;
  if (range.after !== undefined) {
    filtered = filtered.filter((q) => q.gte(q.field('createdAt'), range.after!));
  }
  if (range.before !== undefined) {
    filtered = filtered.filter((q) => q.lte(q.field('createdAt'), range.before!));
  }
  return filtered;
}

function inviteResult(invite: Pick<Doc<'campusBetaInvites'>, '_id' | 'expiresAt'>, email: string) {
  return {
    inviteId: invite._id,
    email,
    expiresAt: invite.expiresAt,
    mailto: `mailto:${email}`,
  };
}

async function writeAudit(
  ctx: Pick<MutationCtx, 'db'>,
  admin: { universityId: string; tokenIdentifier: string; verifiedEmail: string },
  action: string,
  targetTable: 'campusBetaApplications' | 'campusBetaInvites' | 'campusBetaSettings',
  targetId: Id<'campusBetaApplications'> | Id<'campusBetaInvites'> | string,
  reason?: string,
) {
  await ctx.db.insert('campusAdminAuditLogs', {
    universityId: admin.universityId,
    adminTokenIdentifier: admin.tokenIdentifier,
    adminEmail: admin.verifiedEmail,
    action,
    targetTable,
    targetId: String(targetId),
    reason,
    createdAt: Date.now(),
  });
}
