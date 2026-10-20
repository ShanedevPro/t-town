import { ConvexError, v } from 'convex/values';
import { internalMutation, mutation, query } from './_generated/server';
import { resolveEntryIdentity } from './campusEntry';
import { accountAccess, classifyRegistryEmail, exactEmailInvitation } from './schoolRegistry/access';
import { exactEmailDomain } from '../shared/schoolRegistry';
import { activationWaitingState, entryPolicy } from './betaAccess/policy';
import { requireAdminActor, campusIdentityArgValidators } from './campus/identity';
import type { MutationCtx, QueryCtx } from './_generated/server';
import {
  activationCapacity,
  consumeActivationSlot,
  INITIAL_ACTIVATION_LIMIT,
  inspectActivationHistory,
} from './betaAccess/capacity';
const identityArgs = {
  tokenIdentifier: v.optional(v.string()),
  verifiedEmail: v.optional(v.string()),
};
const WINDOW_MS = 15 * 60 * 1000;
export async function codeDigest(code: string) {
  const pepper = process.env.TTOWN_BETA_CODE_PEPPER;
  if (!pepper) throw new ConvexError('Beta access is not configured.');
  const data = new TextEncoder().encode(`${pepper}\0${code.trim()}`);
  const bytes = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(bytes), (v) => v.toString(16).padStart(2, '0')).join('');
}
async function identity(
  ctx: QueryCtx | MutationCtx,
  args: { tokenIdentifier?: string; verifiedEmail?: string },
) {
  const user = await resolveEntryIdentity(ctx, args);
  if (!user.tokenIdentifier || !user.verifiedEmail)
    throw new ConvexError('Verify your school email before continuing.');
  return { token: user.tokenIdentifier, email: user.verifiedEmail };
}
async function requireInvitationNotBeingDeleted(ctx: MutationCtx, email: string) {
  for (const status of ['processing', 'failed'] as const) {
    const jobs = ctx.db.query('campusAccountDeletionJobs')
      .withIndex('byStatusUpdatedAt', (q) => q.eq('status', status));
    for await (const job of jobs) {
      if (!job.clerkDeletedAt) continue;
      const token = job.tokenIdentifier;
      // Use the same trusted email sources and successor ownership as cleanup.
      const [registration, admission, profile, application, request, invite] = await Promise.all([
        ctx.db.query('townRegistrations').withIndex('byAccount', (q) => q.eq('tokenIdentifier', token)).first(),
        ctx.db.query('accountAdmissions').withIndex('byAccount', (q) => q.eq('tokenIdentifier', token)).first(),
        ctx.db.query('studentProfiles').withIndex('byTokenIdentifier', (q) => q.eq('tokenIdentifier', token)).first(),
        ctx.db.query('campusBetaApplications').withIndex('byApplicantTokenIdentifier', (q) => q.eq('applicantTokenIdentifier', token)).first(),
        ctx.db.query('campusRequests').withIndex('byTokenIdentifier', (q) => q.eq('tokenIdentifier', token)).first(),
        ctx.db.query('campusBetaInvites').withIndex('byTokenIdentifier', (q) => q.eq('tokenIdentifier', token)).first(),
      ]);
      if (![job.email, registration?.verifiedEmail, admission?.verifiedEmail, profile?.verifiedEmail,
        application?.email, request?.verifiedEmail, invite?.email]
        .some((value) => value?.trim().toLowerCase() === email)) continue;
      const [otherRegistration, otherAdmission] = await Promise.all([
        ctx.db.query('townRegistrations').withIndex('byEmail', (q) => q.eq('verifiedEmail', email))
          .filter((q) => q.neq(q.field('tokenIdentifier'), token)).first(),
        ctx.db.query('accountAdmissions').withIndex('byEmail', (q) => q.eq('verifiedEmail', email))
          .filter((q) => q.neq(q.field('tokenIdentifier'), token)).first(),
      ]);
      if (!otherRegistration && !otherAdmission)
        throw new ConvexError('Account deletion is being processed. Retry after completion.');
    }
  }
}
export async function betaState(ctx: QueryCtx | MutationCtx, token: string, email: string) {
  const access = await accountAccess(ctx.db, token, email);
  const registration = await ctx.db
    .query('townRegistrations')
    .withIndex('byAccount', (q) => q.eq('tokenIdentifier', token))
    .unique();
  const revoked = access.revoked || registration?.accessStatus === 'revoked';
  const validRegistration = registration?.verifiedEmail === email;
  return {
    state: revoked
      ? 'revoked'
      : access.admitted
        ? 'game'
        : access.classification.status !== 'supported'
          ? 'unapproved'
          : !validRegistration
            ? 'registration_required'
            : registration?.codeGrant
              ? 'profile'
              : 'waiting',
    homeUniversityId: access.classification.homeUniversityId,
    email,
    unlocked: Boolean(validRegistration && registration?.codeGrant && !revoked),
    admitted: access.admitted && !revoked,
    ...(!revoked && !access.admitted && !registration?.codeGrant
      ? await activationWaitingState(ctx.db) : {}),
  };
}
export const getMyBetaAccess = query({
  args: identityArgs,
  handler: async (ctx, args) => {
    const user = await identity(ctx, args);
    return betaState(ctx, user.token, user.email);
  },
});
export const registerVerifiedAccount = mutation({
  args: {
    ...identityArgs,
    homeUniversityId: v.optional(v.string()),
    // Compatibility: ignore older clients' code field; activation uses server policy.
    code: v.optional(v.string()),
    // A submitted registration must create a new account. A verified Clerk
    // session may resume an interrupted account-creation request idempotently.
    intent: v.optional(v.union(v.literal('create'), v.literal('resume'))),
  },
  handler: async (ctx, args) => {
    const user = await identity(ctx, args);
    const access = await accountAccess(ctx.db, user.token, user.email);
    if (access.revoked)
      throw new ConvexError({
        code: 'ACCOUNT_REVOKED',
        message: 'Account access has been revoked.',
      });
    if (access.classification.status !== 'supported' || !access.classification.homeUniversityId)
      throw new ConvexError({
        code: 'REGISTRATION_EMAIL_UNAPPROVED',
        message: 'Your school email has not been approved. Report an issue for review.',
      });
    if (args.homeUniversityId && args.homeUniversityId !== access.classification.homeUniversityId)
      throw new ConvexError({
        code: 'REGISTRATION_SCHOOL_MISMATCH',
        message: 'Selected school does not match the verified email.',
      });
    const existing = await ctx.db
      .query('townRegistrations')
      .withIndex('byAccount', (q) => q.eq('tokenIdentifier', user.token))
      .unique();
    if (existing?.accessStatus === 'revoked')
      throw new ConvexError({
        code: 'ACCOUNT_REVOKED',
        message: 'Account access has been revoked.',
      });
    const [emailAccounts, emailAdmissions] = await Promise.all([
      ctx.db
        .query('townRegistrations')
        .withIndex('byEmail', (q) => q.eq('verifiedEmail', user.email))
        .collect(),
      ctx.db
        .query('accountAdmissions')
        .withIndex('byEmail', (q) => q.eq('verifiedEmail', user.email))
        .collect(),
    ]);
    if (
      emailAccounts.some((row) => row.tokenIdentifier !== user.token) ||
      emailAdmissions.some((row) => row.tokenIdentifier !== user.token) ||
      (args.intent !== 'resume' && (existing || access.admitted))
    ) {
      // Reject before patching a registration or consuming an activation slot. Waiting
      // and profile-incomplete accounts are already registered too.
      throw new ConvexError({
        code: 'ACCOUNT_ALREADY_REGISTERED',
        message: 'This email is already registered. Please log in.',
      });
    }
    const now = Date.now();
    const values = {
      verifiedEmail: user.email,
      verifiedEmailDomain: access.classification.domain,
      homeUniversityId: access.classification.homeUniversityId,
      updatedAt: now,
    };
    const id = existing
      ? existing._id
      : await ctx.db.insert('townRegistrations', {
          tokenIdentifier: user.token,
          townId: 'ttown',
          ...values,
          accessStatus: 'waiting',
          createdAt: now,
        });
    if (existing && existing.verifiedEmail !== user.email) await ctx.db.patch(id, values);
    const accepted = existing?.codeGrant ? true : await activateAutomatically(ctx, user.token, user.email);
    const result = { accepted };
    return { ...(await betaState(ctx, user.token, user.email)), ...result };
  },
});
async function activateAutomatically(ctx: MutationCtx, token: string, email: string) {
  const access = await accountAccess(ctx.db, token, email);
  const registration = await ctx.db.query('townRegistrations')
    .withIndex('byAccount', q => q.eq('tokenIdentifier', token)).unique();
  if (access.revoked || registration?.accessStatus === 'revoked')
    throw new ConvexError('Account access has been revoked.');
  if (!registration || registration.verifiedEmail !== email)
    throw new ConvexError('Complete verified registration first.');
  if (access.classification.status !== 'supported' ||
      access.classification.homeUniversityId !== registration.homeUniversityId)
    throw new ConvexError('Your school email has not been approved.');
  if (registration.codeGrant) return true;
  if (!access.admitted && (await entryPolicy(ctx.db))?.requireInvitationCode) return false;
  if (!await consumeActivationSlot(ctx, token, 'automatic-entry', true)) return false;
  const now = Date.now();
  await ctx.db.patch(registration._id, {
    codeGrant: { source: 'automatic', at: now }, accessStatus: 'unlocked', updatedAt: now,
  });
  await ctx.db.insert('betaAccessAudit', {
    administrator: 'automatic-entry', action: 'grant', target: token,
    reason: 'Verified eligible account activated at entry within lifetime capacity',
    after: JSON.stringify({ status: 'unlocked', source: 'automatic' }), at: now,
  });
  return true;
}
async function redeem(ctx: MutationCtx, token: string, email: string, code: string) {
  // Older clients may still call this endpoint after code-free activation is enabled.
  if (!(await entryPolicy(ctx.db))?.requireInvitationCode)
    return { accepted: await activateAutomatically(ctx, token, email) };
  const access = await accountAccess(ctx.db, token, email);
  const registration = await ctx.db
    .query('townRegistrations')
    .withIndex('byAccount', (q) => q.eq('tokenIdentifier', token))
    .unique();
  if (access.revoked || registration?.accessStatus === 'revoked')
    throw new ConvexError('Account access has been revoked.');
  if (!registration || registration.verifiedEmail !== email)
    throw new ConvexError('Complete verified registration first.');
  if (registration.codeGrant) return { accepted: true };
  if (
    access.classification.status !== 'supported' ||
    access.classification.homeUniversityId !== registration.homeUniversityId
  )
    throw new ConvexError('Your school email has not been approved.');
  const now = Date.now();
  const attempt = await ctx.db
    .query('betaCodeAttempts')
    .withIndex('byAccount', (q) => q.eq('tokenIdentifier', token))
    .unique();
  const inWindow = attempt && now - attempt.windowStart < WINDOW_MS;
  if (inWindow && attempt.failures >= 5)
    return { accepted: false, retryAfterMs: WINDOW_MS - (now - attempt.windowStart) };
  const current = await ctx.db
    .query('townBetaCodes')
    .withIndex('byKey', (q) => q.eq('key', 'shared-v1'))
    .unique();
  const accepted = Boolean(
    current?.enabled && code.length <= 128 && current.digest === (await codeDigest(code)),
  );
  if (accepted && current) {
    await consumeActivationSlot(ctx, token, 'beta-code');
    await ctx.db.patch(registration._id, {
      codeGrant: { source: 'code', codeId: current._id, revision: current.revision, at: now },
      accessStatus: 'unlocked',
      updatedAt: now,
    });
    if (attempt) await ctx.db.delete(attempt._id);
    return { accepted: true };
  }
  const values = {
    windowStart: inWindow ? attempt.windowStart : now,
    failures: (inWindow ? attempt.failures : 0) + 1,
    updatedAt: now,
  };
  if (attempt) await ctx.db.patch(attempt._id, values);
  else await ctx.db.insert('betaCodeAttempts', { tokenIdentifier: token, ...values });
  // Return a failure rather than throw: failed attempts must commit transactionally.
  return {
    accepted: false,
    retryAfterMs: values.failures >= 5 ? WINDOW_MS - (now - values.windowStart) : undefined,
  };
}
export const redeemBetaCode = mutation({
  args: { ...identityArgs, code: v.string() },
  handler: async (ctx, args) => {
    const user = await identity(ctx, args);
    return redeem(ctx, user.token, user.email, args.code);
  },
});
export const initializeSharedCode = internalMutation({
  args: {},
  handler: async (ctx) => {
    const existing = await ctx.db
      .query('townBetaCodes')
      .withIndex('byKey', (q) => q.eq('key', 'shared-v1'))
      .unique();
    if (existing) return { initialized: false };
    const code = process.env.TTOWN_INITIAL_BETA_CODE;
    if (!code?.trim())
      throw new ConvexError('Initial beta code must be provided through server configuration.');
    const now = Date.now();
    await ctx.db.insert('townBetaCodes', {
      key: 'shared-v1',
      digest: await codeDigest(code),
      enabled: true,
      revision: 1,
      createdAt: now,
      updatedAt: now,
      updatedBy: 'server-initialization',
    });
    await ctx.db.insert('betaAccessAudit', {
      administrator: 'server-initialization',
      action: 'code_initialized',
      target: 'shared-v1',
      reason: 'Initialize the configured shared code',
      after: JSON.stringify({ enabled: true, revision: 1 }),
      at: now,
    });
    return { initialized: true };
  },
});
export const adminSnapshot = query({
  args: campusIdentityArgValidators,
  handler: async (ctx, args) => {
    await requireAdminActor(ctx, args);
    const codes = await ctx.db.query('townBetaCodes').collect();
    const accounts = await ctx.db.query('townRegistrations').collect();
    const capacity = await activationCapacity(ctx.db);
    const policy = await entryPolicy(ctx.db);
    const history = capacity ? null : await inspectActivationHistory(ctx.db);
    return {
      capacity: capacity
        ? {
            initialized: true,
            limit: capacity.limit,
            used: capacity.used,
            revision: capacity.revision,
            ambiguousAccounts: 0,
          }
        : {
            initialized: false,
            limit: INITIAL_ACTIVATION_LIMIT,
            used: history!.observedUsed,
            revision: 0,
            ambiguousAccounts: history!.ambiguousAccounts,
          },
      entryPolicy: {
        requireInvitationCode: policy?.requireInvitationCode ?? false,
        revision: policy?.revision ?? 0,
      },
      codes: codes.map(({ digest: _digest, ...code }) => code),
      accounts,
      emailInvitations: await ctx.db.query('townEmailInvitations').collect(),
      audit: await ctx.db.query('betaAccessAudit').withIndex('byAt').order('desc').take(100),
    };
  },
});
export const manageEntryPolicy = mutation({
  args: {
    ...campusIdentityArgValidators,
    requireInvitationCode: v.boolean(), expectedRevision: v.number(), reason: v.string(),
  },
  handler: async (ctx, args) => {
    const admin = await requireAdminActor(ctx, args);
    const reason = args.reason.trim();
    if (reason.length < 8 || reason.length > 1000) throw new ConvexError('Provide a review reason of 8–1000 characters.');
    const row = await entryPolicy(ctx.db);
    if ((row?.revision ?? 0) !== args.expectedRevision)
      throw new ConvexError('Entry policy changed. Reload before saving.');
    const values = { key: 'ttown' as const, requireInvitationCode: args.requireInvitationCode,
      revision: (row?.revision ?? 0) + 1, updatedAt: Date.now(), updatedBy: admin.tokenIdentifier };
    if (row) await ctx.db.patch(row._id, values);
    else await ctx.db.insert('townEntryPolicies', values);
    await ctx.db.insert('betaAccessAudit', {
      administrator: admin.tokenIdentifier, action: 'entry_policy_changed', target: 'ttown', reason,
      before: JSON.stringify({ requireInvitationCode: row?.requireInvitationCode ?? false }),
      after: JSON.stringify({ requireInvitationCode: values.requireInvitationCode, revision: values.revision }),
      at: values.updatedAt,
    });
  },
});
export const manageEmailInvitation = mutation({
  args: {
    ...campusIdentityArgValidators,
    email: v.string(),
    status: v.union(v.literal('allowed'), v.literal('revoked')),
    expectedRevision: v.number(),
    reason: v.string(),
  },
  handler: async (ctx, args) => {
    const admin = await requireAdminActor(ctx, args);
    const email = args.email.trim().toLowerCase();
    const reason = args.reason.trim();
    if (!exactEmailDomain(email) || email.includes('*'))
      throw new ConvexError('Enter one exact email address without wildcards.');
    if (reason.length < 8 || reason.length > 1000)
      throw new ConvexError('Provide a review reason of 8–1000 characters.');
    const existing = await exactEmailInvitation(ctx.db, email);
    if ((existing?.revision ?? 0) !== args.expectedRevision)
      throw new ConvexError('REVISION_CONFLICT: Invitation changed. Reload before saving.');
    if (!existing && args.status === 'revoked')
      throw new ConvexError('Invitation not found.');
    if (args.status === 'allowed' && (await classifyRegistryEmail(ctx.db, email)).status === 'supported')
      throw new ConvexError('Approved school emails use normal registration.');
    await requireInvitationNotBeingDeleted(ctx, email);
    if (existing?.status === args.status) return { revision: existing.revision };
    const now = Date.now();
    const values = { email, status: args.status, revision: (existing?.revision ?? 0) + 1,
      updatedAt: now, updatedBy: admin.tokenIdentifier };
    if (existing) await ctx.db.patch(existing._id, values);
    else await ctx.db.insert('townEmailInvitations', { ...values, createdAt: now });
    await ctx.db.insert('betaAccessAudit', {
      administrator: admin.tokenIdentifier, action: `email_invitation_${args.status}`,
      target: `email:${email}`, reason, before: existing ? JSON.stringify(existing) : undefined,
      after: JSON.stringify(values), at: now,
    });
    return { revision: values.revision };
  },
});
export const manageActivationLimit = mutation({
  args: {
    ...campusIdentityArgValidators,
    limit: v.number(),
    expectedRevision: v.number(),
    reason: v.string(),
    // Only used for explicit reconciliation BEFORE the lifetime counter exists.
    historicalUsed: v.optional(v.number()),
    expectedObservedUsed: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const admin = await requireAdminActor(ctx, args);
    const reason = args.reason.trim();
    if (reason.length < 8) throw new ConvexError('Provide a review reason.');
    if (!Number.isSafeInteger(args.limit) || args.limit < 0)
      throw new ConvexError('Use a nonnegative whole activation limit.');
    const row = await activationCapacity(ctx.db);
    if ((row?.revision ?? 0) !== args.expectedRevision)
      throw new ConvexError('Activation usage changed. Reload before saving.');
    const now = Date.now();
    let used: number;
    if (row) {
      if (args.historicalUsed !== undefined)
        throw new ConvexError('Initialized lifetime usage cannot be rewritten.');
      used = row.used;
      await ctx.db.patch(row._id, {
        limit: args.limit,
        revision: row.revision + 1,
        updatedAt: now,
        updatedBy: admin.tokenIdentifier,
      });
    } else {
      const history = await inspectActivationHistory(ctx.db);
      if (args.expectedObservedUsed !== history.observedUsed)
        throw new ConvexError('Activation history changed. Reload before saving.');
      if (history.ambiguousAccounts && args.historicalUsed === undefined)
        throw new ConvexError('Historical deleted activations need explicit reconciliation.');
      used = args.historicalUsed ?? history.observedUsed;
      if (!Number.isSafeInteger(used) || used < history.observedUsed)
        throw new ConvexError('Historical usage cannot be below the preserved evidence count.');
      await ctx.db.insert('townActivationCapacity', {
        key: 'ttown',
        limit: args.limit,
        used,
        revision: 1,
        initializedAt: now,
        updatedAt: now,
        updatedBy: admin.tokenIdentifier,
      });
    }
    await ctx.db.insert('betaAccessAudit', {
      administrator: admin.tokenIdentifier,
      action: row ? 'capacity_changed' : 'capacity_initialized',
      target: 'ttown',
      reason,
      before: row
        ? JSON.stringify({ limit: row.limit, used: row.used, revision: row.revision })
        : undefined,
      after: JSON.stringify({
        limit: args.limit,
        used,
        reconciled: args.historicalUsed !== undefined,
      }),
      at: now,
    });
  },
});
export const manageCode = mutation({
  args: {
    ...campusIdentityArgValidators,
    enabled: v.boolean(),
    code: v.optional(v.string()),
    expectedRevision: v.number(),
    reason: v.string(),
  },
  handler: async (ctx, args) => {
    const admin = await requireAdminActor(ctx, args);
    const reason = args.reason.trim();
    if (reason.length < 8) throw new ConvexError('Provide a review reason.');
    const row = await ctx.db
      .query('townBetaCodes')
      .withIndex('byKey', (q) => q.eq('key', 'shared-v1'))
      .unique();
    if (!row || row.revision !== args.expectedRevision)
      throw new ConvexError('The code was changed by another administrator. Reload.');
    if (args.code !== undefined && (!args.code.trim() || args.code.length > 128))
      throw new ConvexError('Use a nonempty code of at most 128 characters.');
    const now = Date.now();
    const values = {
      enabled: args.enabled,
      revision: row.revision + 1,
      updatedAt: now,
      updatedBy: admin.tokenIdentifier,
      ...(args.code !== undefined ? { digest: await codeDigest(args.code) } : {}),
    };
    await ctx.db.patch(row._id, values);
    await ctx.db.insert('betaAccessAudit', {
      administrator: admin.tokenIdentifier,
      action: 'code_changed',
      target: row.key,
      reason,
      before: JSON.stringify({ enabled: row.enabled, revision: row.revision }),
      after: JSON.stringify({
        enabled: values.enabled,
        revision: values.revision,
        rotated: args.code !== undefined,
      }),
      at: now,
    });
  },
});
export const manageAccount = mutation({
  args: {
    ...campusIdentityArgValidators,
    registrationId: v.id('townRegistrations'),
    operation: v.union(v.literal('grant'), v.literal('revoke')),
    reason: v.string(),
  },
  handler: async (ctx, args) => {
    const admin = await requireAdminActor(ctx, args);
    if (args.reason.trim().length < 8) throw new ConvexError('Provide a review reason.');
    const row = await ctx.db.get(args.registrationId);
    if (!row) throw new ConvexError('Account not found.');
    const deletion = await ctx.db.query('campusAccountDeletionJobs')
      .withIndex('byTokenIdentifier', (q) => q.eq('tokenIdentifier', row.tokenIdentifier)).first();
    if (deletion?.clerkDeletedAt)
      throw new ConvexError('Account deletion is being processed.');
    const now = Date.now();
    if (args.operation === 'grant') {
      const access = await accountAccess(ctx.db, row.tokenIdentifier, row.verifiedEmail);
      if (
        access.revoked ||
        row.accessStatus === 'revoked' ||
        access.classification.status !== 'supported' ||
        access.classification.homeUniversityId !== row.homeUniversityId
      )
        throw new ConvexError('A grant cannot override revocation or an unapproved school email.');
      if (!row.codeGrant)
        await consumeActivationSlot(ctx, row.tokenIdentifier, admin.tokenIdentifier);
      await ctx.db.patch(row._id, {
        codeGrant: row.codeGrant ?? { source: 'manual', by: admin.tokenIdentifier, at: now },
        accessStatus: 'unlocked',
        updatedAt: now,
      });
    } else {
      await ctx.db.patch(row._id, { accessStatus: 'revoked', updatedAt: now });
      const admission = await ctx.db
        .query('accountAdmissions')
        .withIndex('byAccount', (q) => q.eq('tokenIdentifier', row.tokenIdentifier))
        .unique();
      if (admission) await ctx.db.patch(admission._id, { status: 'revoked', updatedAt: now });
    }
    await ctx.db.insert('betaAccessAudit', {
      administrator: admin.tokenIdentifier,
      action: args.operation,
      target: row.tokenIdentifier,
      reason: args.reason.trim(),
      before: JSON.stringify({ status: row.accessStatus }),
      after: JSON.stringify({ status: args.operation === 'grant' ? 'unlocked' : 'revoked' }),
      at: now,
    });
  },
});

export const previewGeneration = query({
  args: {},
  handler: () =>
    process.env.TTOWN_ENV === 'development' && process.env.TTOWN_ALLOW_SIMULATED_IDENTITY === 'true'
      ? (process.env.TTOWN_LOCAL_PREVIEW_GENERATION ?? null)
      : null,
});
