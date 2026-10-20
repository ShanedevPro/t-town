import { makeFunctionReference } from 'convex/server';
import type { Doc, Id } from '../_generated/dataModel';
import type { MutationCtx, QueryCtx } from '../_generated/server';
import { readEmailRuntimeConfig, utcDateKey } from '../clerkEmail';
import {
  readEmailFingerprintKey,
  readPreviousInternalSecret,
  recipientFingerprint,
} from '../emailFingerprint';
import { isUnactivatedInviteExpired } from './invites';

export const sendInviteEmailRef = makeFunctionReference<
  'action',
  {
    deliveryId: Id<'campusInviteEmailDeliveries'>;
  },
  null
>('campusInviteEmailAction:send');

export const inviteEmailEnabled = () => process.env.TTOWN_INVITE_EMAIL_ENABLED === 'true';

export async function currentInviteEmail(db: QueryCtx['db'], invite: Doc<'campusBetaInvites'>) {
  return db
    .query('campusInviteEmailDeliveries')
    .withIndex('byInviteGeneration', (q) =>
      q.eq('inviteId', invite._id).eq('generation', invite.emailGeneration ?? 0),
    )
    .unique();
}

export async function enqueueInviteEmail(ctx: MutationCtx, invite: Doc<'campusBetaInvites'>) {
  if (!inviteEmailEnabled() || !invite.tokenIdentifier) return null;
  const existing = await currentInviteEmail(ctx.db, invite);
  if (existing) return existing._id;
  const now = Date.now();
  const deliveryId = await ctx.db.insert('campusInviteEmailDeliveries', {
    inviteId: invite._id,
    generation: invite.emailGeneration ?? 0,
    universityId: invite.universityId,
    recipientTokenIdentifier: invite.tokenIdentifier,
    status: 'queued',
    attempts: 0,
    createdAt: now,
    updatedAt: now,
  });
  await ctx.db.patch(invite._id, { emailQueuedGeneration: invite.emailGeneration ?? 0 });
  await ctx.scheduler.runAfter(0, sendInviteEmailRef, { deliveryId });
  return deliveryId;
}

export async function cancelInviteEmail(ctx: MutationCtx, invite: Doc<'campusBetaInvites'>) {
  const delivery = await currentInviteEmail(ctx.db, invite);
  // A request already handed to the provider cannot be recalled. Keep its result visible.
  if (delivery && (delivery.status === 'queued' || delivery.status === 'failed')) {
    await ctx.db.patch(delivery._id, { status: 'canceled', updatedAt: Date.now() });
    await writeInviteEmailAudit(ctx, delivery, 'invite_email:canceled');
  }
}

export async function validInviteForDelivery(
  ctx: MutationCtx,
  delivery: Doc<'campusInviteEmailDeliveries'>,
) {
  const invite = await ctx.db.get(delivery.inviteId);
  if (
    !invite ||
    invite.status !== 'invited' ||
    isUnactivatedInviteExpired(invite) ||
    (invite.emailGeneration ?? 0) !== delivery.generation ||
    invite.tokenIdentifier !== delivery.recipientTokenIdentifier ||
    !invite.applicationId
  )
    return null;
  const application = await ctx.db.get(invite.applicationId);
  if (!application || application.applicantTokenIdentifier !== delivery.recipientTokenIdentifier)
    return null;
  const deletion = await ctx.db
    .query('campusAccountDeletionJobs')
    .withIndex('byTokenIdentifier', (q) =>
      q.eq('tokenIdentifier', delivery.recipientTokenIdentifier),
    )
    .first();
  if (deletion && deletion.status !== 'canceled') return null;
  return invite;
}

export async function writeInviteEmailAudit(
  ctx: MutationCtx,
  delivery: Doc<'campusInviteEmailDeliveries'>,
  action: string,
  reason?: string,
  actor?: { tokenIdentifier: string; verifiedEmail: string },
) {
  await ctx.db.insert('campusAdminAuditLogs', {
    universityId: delivery.universityId,
    adminTokenIdentifier: actor?.tokenIdentifier ?? 'system:invitation-email',
    adminEmail: actor?.verifiedEmail ?? 'system',
    action,
    targetTable: 'campusInviteEmailDeliveries',
    targetId: delivery._id,
    ...(reason ? { reason } : {}),
    createdAt: Date.now(),
  });
}

// Invitation attempts share the authentication mail global and recipient caps.
// They do not masquerade as Clerk events or consume a Clerk template/source allowance.
export async function reserveInviteEmailQuota(ctx: MutationCtx, email: string, now: number) {
  const config = readEmailRuntimeConfig();
  if (config.mode !== 'aliyun') throw new Error('Invitation delivery requires Aliyun mode.');
  const key = readEmailFingerprintKey();
  const previousKey = readPreviousInternalSecret('TTOWN_EMAIL_FINGERPRINT_SECRET', key);
  const recipientHash = await recipientFingerprint(email, key);
  const previousHash = previousKey ? await recipientFingerprint(email, previousKey) : undefined;
  const dateKey = utcDateKey(now);
  const global = await ctx.db
    .query('emailGlobalDailyQuotas')
    .withIndex('byDate', (q) => q.eq('dateKey', dateKey))
    .unique();
  const recipient = await ctx.db
    .query('emailRecipientDailyQuotas')
    .withIndex('byRecipientDate', (q) =>
      q.eq('recipientHash', recipientHash).eq('dateKey', dateKey),
    )
    .unique();
  const previousRecipient = previousHash
    ? await ctx.db
        .query('emailRecipientDailyQuotas')
        .withIndex('byRecipientDate', (q) =>
          q.eq('recipientHash', previousHash).eq('dateKey', dateKey),
        )
        .unique()
    : null;
  if (
    (global?.count ?? 0) >= config.dailyLimit ||
    (recipient?.count ?? 0) + (previousRecipient?.count ?? 0) >= config.recipientDailyLimit
  )
    return false;
  // Preserve the conservative partition of pre-template legacy quota rows.
  const counts = (row: typeof global | typeof recipient) => ({
    verificationCount: row?.verificationCount ?? Math.floor((row?.count ?? 0) / 2),
    resetCount: row?.resetCount ?? Math.ceil((row?.count ?? 0) / 2),
  });
  if (global)
    await ctx.db.patch(global._id, { ...counts(global), count: global.count + 1, updatedAt: now });
  else
    await ctx.db.insert('emailGlobalDailyQuotas', {
      dateKey,
      count: 1,
      ...counts(null),
      createdAt: now,
      updatedAt: now,
    });
  if (recipient)
    await ctx.db.patch(recipient._id, {
      ...counts(recipient),
      count: recipient.count + 1,
      updatedAt: now,
    });
  else
    await ctx.db.insert('emailRecipientDailyQuotas', {
      recipientHash,
      dateKey,
      count: 1,
      ...counts(null),
      createdAt: now,
      updatedAt: now,
    });
  return true;
}

export function invitationMessage(email: string, expiresAt: number | undefined) {
  const url = process.env.TTOWN_INVITE_ENTRY_URL?.trim();
  if (!url) {
    throw new Error(
      'Set TTOWN_INVITE_ENTRY_URL to your instance\'s HTTPS entry URL before sending invitation emails.',
    );
  }
  const parsed = new URL(url);
  if (
    parsed.protocol !== 'https:' ||
    parsed.username ||
    parsed.password ||
    parsed.hash ||
    parsed.search
  ) {
    throw new Error('Invalid invitation entry URL.');
  }
  const expiry = expiresAt
    ? new Date(expiresAt).toISOString().replace('T', ' ').replace('.000Z', ' UTC')
    : '—';
  return {
    recipient: email,
    subject: 'T-Town 内测邀请 / Your T-Town beta invitation',
    textBody: `你的 T-Town 内测申请已获批准。\n请使用已注册的校园邮箱 ${email} 登录并激活邀请，无需重新注册。\n登录后，请按页面提示创建校园档案，即可进入小镇。\n入口：${url}\n邀请有效期至：${expiry}\n\nYour T-Town beta application has been approved.\nSign in with your existing campus account (${email}) to activate your invitation. You do not need to register again.\nAfter signing in, follow the on-screen instructions to create your campus profile and enter the town.\nOpen T-Town: ${url}\nInvitation expires: ${expiry}\n`,
  };
}
