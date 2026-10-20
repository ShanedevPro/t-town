import { ConvexError } from 'convex/values';
import type { DatabaseReader, MutationCtx } from '../_generated/server';
import { deletedBetaAccountKey } from './deletedAccount';

export const INITIAL_ACTIVATION_LIMIT = 300;

export async function activationCapacity(db: DatabaseReader) {
  return db
    .query('townActivationCapacity')
    .withIndex('byKey', (q) => q.eq('key', 'ttown'))
    .unique();
}

/** Run only before initialization. Never derive lifetime usage from live rows afterwards. */
export async function inspectActivationHistory(db: DatabaseReader) {
  const [registrations, admissions, audit, deletions] = await Promise.all([
    db.query('townRegistrations').collect(),
    db.query('accountAdmissions').collect(),
    db.query('betaAccessAudit').collect(),
    db.query('campusAccountDeletionJobs').collect(),
  ]);
  // Admissions prove prior access too, including grandfathered, revoked accounts.
  const accounts = new Set(await Promise.all([
    ...admissions.map((row) => row.tokenIdentifier),
    ...registrations.filter((row) => row.codeGrant).map((row) => row.tokenIdentifier),
    ...audit.filter((row) => row.action === 'grant').map((row) => row.target),
  ].map(deletedBetaAccountKey)));
  // Older deleted code grants left no activation audit. Do not guess their count.
  const ambiguous = new Set(
    (await Promise.all(deletions.map((row) => deletedBetaAccountKey(row.tokenIdentifier))))
      .filter((key) => !accounts.has(key)),
  );
  return { observedUsed: accounts.size, ambiguousAccounts: ambiguous.size };
}

export async function initializeActivationCapacity(ctx: MutationCtx, by: string) {
  const existing = await activationCapacity(ctx.db);
  if (existing) return existing;
  const history = await inspectActivationHistory(ctx.db);
  if (history.ambiguousAccounts)
    throw new ConvexError({
      code: 'BETA_CAPACITY_REVIEW_REQUIRED',
      message: 'Review historical activation usage in Beta access before granting new access.',
    });
  const now = Date.now();
  const id = await ctx.db.insert('townActivationCapacity', {
    key: 'ttown',
    limit: INITIAL_ACTIVATION_LIMIT,
    used: history.observedUsed,
    revision: 1,
    initializedAt: now,
    updatedAt: now,
    updatedBy: by,
  });
  await ctx.db.insert('betaAccessAudit', {
    administrator: by,
    action: 'capacity_initialized',
    target: 'ttown',
    reason: 'Backfill preserved grant and admission history',
    after: JSON.stringify(history),
    at: now,
  });
  return (await ctx.db.get(id))!;
}

/** The singleton write serializes concurrent first grants in the same Convex transaction. */
export async function consumeActivationSlot(
  ctx: MutationCtx, token: string, by: string, waitIfUnavailable = false,
) {
  // Already admitted accounts and preserved grants have already consumed a slot.
  const [admission, audits] = await Promise.all([
    ctx.db
      .query('accountAdmissions')
      .withIndex('byAccount', (q) => q.eq('tokenIdentifier', token))
      .unique(),
    ctx.db
      .query('betaAccessAudit')
      .withIndex('byTarget', (q) => q.eq('target', token))
      .collect(),
  ]);
  const alreadyActivated = Boolean(admission || audits.some((row) => row.action === 'grant'));
  const existing = await activationCapacity(ctx.db);
  if (!existing && waitIfUnavailable && (await inspectActivationHistory(ctx.db)).ambiguousAccounts)
    return alreadyActivated;
  const capacity = existing ?? await initializeActivationCapacity(ctx, by);
  if (alreadyActivated) return true;
  if (capacity.used >= capacity.limit) {
    if (waitIfUnavailable) return false;
    throw new ConvexError({
      code: 'BETA_CAPACITY_FULL',
      message:
        'All beta places are currently allocated. Your registered account remains on the waiting list.',
    });
  }
  const now = Date.now();
  await ctx.db.patch(capacity._id, {
    used: capacity.used + 1,
    revision: capacity.revision + 1,
    updatedAt: now,
    updatedBy: by,
  });
  return true;
}
