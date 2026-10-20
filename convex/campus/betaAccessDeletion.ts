import type { Doc } from '../_generated/dataModel';
import type { MutationCtx } from '../_generated/server';
import { deletedBetaAccountKey } from '../betaAccess/deletedAccount';
import { ACCOUNT_DELETION_BATCH_SIZE } from './accountDeletion';

const COMPLETE = 'complete';
const stages = ['invitations', 'codes', 'capacity', 'registrations', 'audit'] as const;
type Stage = typeof stages[number];
type Scan = { stage: Stage; cursor: string | null };
function scanState(value?: string): Scan {
  if (!value) return { stage: 'invitations', cursor: null };
  // Compatibility with an audit-only cursor from an older worker.
  if (!value.startsWith('{')) return { stage: 'audit', cursor: value };
  const state: Scan = JSON.parse(value);
  if (!stages.includes(state.stage) || !(state.cursor === null || typeof state.cursor === 'string'))
    throw new Error('Invalid beta deletion cursor.');
  return state;
}
const escapePattern = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function redactCopies(value: string, token: string, emails: string[], anonymous: string): string {
  if (value === token) return anonymous;
  let result = value.replace(
    new RegExp(`(^|[^A-Za-z0-9_./|:@+-])${escapePattern(token)}(?![A-Za-z0-9_-])`, 'g'),
    (_match, prefix: string) => `${prefix}${anonymous}`,
  );
  for (const email of emails) {
    const address = escapePattern(email);
    const end = '(?![A-Za-z0-9_@-]|\\.[A-Za-z0-9_-])';
    // Match literal query values inside URLs; URLSearchParams would decode '+'.
    result = result.replace(/https?:\/\/[^\s"'<>]+/gi, (url) => url.replace(
      new RegExp(`([?&][^?&#=\\s"'<>]*=)${address}${end}`, 'gi'),
      (_match, prefix: string) => `${prefix}[deleted email]`,
    ));
    result = result.replace(
      new RegExp(`(^|[^A-Za-z0-9.!#$%&'*+/=?^_\`{|}~@-]|https?:\\/\\/[^\\s"'<>]*\\/|(?:^|[\\s;,(])(?:email|verifiedEmail)\\s*=\\s*)${address}${end}`, 'gi'),
      (_match, prefix: string) => `${prefix}[deleted email]`,
    );
  }
  return result;
}

function redactSnapshot(value: string, redact: (text: string) => string): string {
  // Reasons can themselves contain JSON encoded inside JSON string values.
  // Parse failures use the plain matcher; traversal failures remain retryable.
  function decode(text: string): unknown {
    try { return JSON.parse(text); } catch { return undefined; }
  }
  function walk(entry: unknown): { value: unknown; changed: boolean } {
    if (typeof entry === 'string') {
      const parsed = decode(entry);
      if (parsed !== undefined && parsed !== entry) {
        const inner = walk(parsed);
        if (inner.changed) return { value: JSON.stringify(inner.value), changed: true };
      }
      const next = redact(entry);
      return { value: next, changed: next !== entry };
    }
    if (Array.isArray(entry)) {
      const children = entry.map(walk);
      return { value: children.map((child) => child.value), changed: children.some((child) => child.changed) };
    }
    if (entry && typeof entry === 'object') {
      let changed = false;
      const entries = Object.entries(entry).map(([key, item]) => {
        const nextKey = redact(key), next = walk(item);
        changed ||= nextKey !== key || next.changed;
        return [nextKey, next.value];
      });
      return { value: Object.fromEntries(entries), changed };
    }
    return { value: entry, changed: false };
  }
  const parsed = decode(value);
  if (parsed === undefined) return redact(value);
  const next = walk(parsed);
  return next.changed ? JSON.stringify(next.value) : value;
}

export async function scrubBetaAccessBatch(ctx: MutationCtx, job: Doc<'campusAccountDeletionJobs'>): Promise<boolean> {
  const token = job.tokenIdentifier;
  const [registration, admission, profile, application, request, invite] = await Promise.all([
    ctx.db.query('townRegistrations').withIndex('byAccount', (q) => q.eq('tokenIdentifier', token)).first(),
    ctx.db.query('accountAdmissions').withIndex('byAccount', (q) => q.eq('tokenIdentifier', token)).first(),
    ctx.db.query('studentProfiles').withIndex('byTokenIdentifier', (q) => q.eq('tokenIdentifier', token)).first(),
    ctx.db.query('campusBetaApplications').withIndex('byApplicantTokenIdentifier', (q) => q.eq('applicantTokenIdentifier', token)).first(),
    ctx.db.query('campusRequests').withIndex('byTokenIdentifier', (q) => q.eq('tokenIdentifier', token)).first(),
    ctx.db.query('campusBetaInvites').withIndex('byTokenIdentifier', (q) => q.eq('tokenIdentifier', token)).first(),
  ]);
  const emails = [...new Set([
    job.email, registration?.verifiedEmail, admission?.verifiedEmail, profile?.verifiedEmail,
    application?.email, request?.verifiedEmail, invite?.email,
  ].filter((email): email is string => Boolean(email?.trim())).map((email) => email.trim().toLowerCase()))];
  if (!job.email.trim() && emails[0]) await ctx.db.patch(job._id, { email: emails[0] });
  if (!emails.length && job.betaAccessAuditCursor !== COMPLETE) {
    const error = new Error('An original email snapshot is required for privacy reconciliation.');
    error.name = 'AccountDeletionPrivacyReconciliationRequired';
    throw error;
  }

  const shared = new Set<string>();
  for (const email of emails) {
    const [otherRegistration, otherAdmission] = await Promise.all([
      ctx.db.query('townRegistrations').withIndex('byEmail', (q) => q.eq('verifiedEmail', email))
        .filter((q) => q.neq(q.field('tokenIdentifier'), token)).first(),
      ctx.db.query('accountAdmissions').withIndex('byEmail', (q) => q.eq('verifiedEmail', email))
        .filter((q) => q.neq(q.field('tokenIdentifier'), token)).first(),
    ]);
    if (otherRegistration || otherAdmission) { shared.add(email); continue; }
    const invitation = await ctx.db.query('townEmailInvitations')
      .withIndex('byEmail', (q) => q.eq('email', email)).first();
    if (invitation) await ctx.db.delete(invitation._id);
  }
  // Recheck exact invitations through every later phase: an administrator may
  // reissue one while cleanup is running. Never revoke a successor's access.
  const anonymous = await deletedBetaAccountKey(token);
  // This singleton has no scan cursor: old in-flight audit cursors remain valid.
  const policy = await ctx.db.query('townEntryPolicies')
    .withIndex('byKey', q => q.eq('key', 'ttown')).unique();
  if (policy?.updatedBy === token) await ctx.db.patch(policy._id, { updatedBy: anonymous });
  if (job.betaAccessAuditCursor === COMPLETE) return false;

  // Preserve one activation proof before deleting old admission/code-grant rows.
  // The capacity reader groups raw and anonymous targets identically mid-scan.
  if (admission || registration?.codeGrant) {
    const proof = await ctx.db.query('betaAccessAudit')
      .withIndex('byTarget', (q) => q.eq('target', anonymous))
      .filter((q) => q.eq(q.field('action'), 'grant')).first();
    if (!proof) await ctx.db.insert('betaAccessAudit', {
      administrator: 'server-account-deletion', action: 'grant', target: anonymous,
      reason: 'Preserved lifetime activation history during account deletion',
      after: '{"status":"deleted","source":"preserved_activation"}', at: Date.now(),
    });
  }

  const state = scanState(job.betaAccessAuditCursor);
  const options = { cursor: state.cursor, numItems: ACCOUNT_DELETION_BATCH_SIZE };
  let done: boolean, cursor: string;
  if (state.stage === 'invitations') {
    const page = await ctx.db.query('townEmailInvitations').paginate(options);
    for (const row of page.page) if (row.updatedBy === token) await ctx.db.patch(row._id, { updatedBy: anonymous });
    done = page.isDone; cursor = page.continueCursor;
  } else if (state.stage === 'codes') {
    const page = await ctx.db.query('townBetaCodes').paginate(options);
    for (const row of page.page) if (row.updatedBy === token) await ctx.db.patch(row._id, { updatedBy: anonymous });
    done = page.isDone; cursor = page.continueCursor;
  } else if (state.stage === 'capacity') {
    const page = await ctx.db.query('townActivationCapacity').paginate(options);
    for (const row of page.page) if (row.updatedBy === token) await ctx.db.patch(row._id, { updatedBy: anonymous });
    done = page.isDone; cursor = page.continueCursor;
  } else if (state.stage === 'registrations') {
    const page = await ctx.db.query('townRegistrations').paginate(options);
    for (const row of page.page) if (row.codeGrant?.by === token)
      await ctx.db.patch(row._id, { codeGrant: { ...row.codeGrant, by: anonymous } });
    done = page.isDone; cursor = page.continueCursor;
  } else {
    const page = await ctx.db.query('betaAccessAudit').withIndex('byAt').paginate(options);
    for (const row of page.page) {
      const ownsHistory = row.target === token || row.target === anonymous || row.administrator === token;
      const redact = (text: string) => redactCopies(text, token, ownsHistory ? emails : emails.filter((email) => !shared.has(email)), anonymous);
      const next = {
        administrator: redact(row.administrator), target: redact(row.target),
        reason: redactSnapshot(row.reason, redact),
        ...(row.before === undefined ? {} : { before: redactSnapshot(row.before, redact) }),
        after: redactSnapshot(row.after, redact),
      };
      if (Object.entries(next).some(([key, value]) => row[key as keyof typeof next] !== value)) await ctx.db.patch(row._id, next);
    }
    done = page.isDone; cursor = page.continueCursor;
  }
  const nextStage = stages[stages.indexOf(state.stage) + 1];
  const complete = done && !nextStage;
  await ctx.db.patch(job._id, { betaAccessAuditCursor: complete ? COMPLETE : JSON.stringify({
    stage: done ? nextStage : state.stage, cursor: done ? null : cursor,
  }) });
  return !complete;
}
