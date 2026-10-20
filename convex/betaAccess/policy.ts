import type { DatabaseReader } from '../_generated/server';
import type { ActivationWaitingReason } from '../campus/entryState';
import { activationCapacity, inspectActivationHistory } from './capacity';

export async function entryPolicy(db: DatabaseReader) {
  return db
    .query('townEntryPolicies')
    .withIndex('byKey', (q) => q.eq('key', 'ttown'))
    .unique();
}

export async function activationWaitingState(db: DatabaseReader) {
  const [policy, capacity] = await Promise.all([entryPolicy(db), activationCapacity(db)]);
  const invitationCodeRequired = policy?.requireInvitationCode ?? false;
  let activationWaitingReason: ActivationWaitingReason;
  if (capacity && capacity.used >= capacity.limit) activationWaitingReason = 'capacity_full';
  else if (!capacity && (await inspectActivationHistory(db)).ambiguousAccounts)
    activationWaitingReason = 'capacity_review_required';
  else activationWaitingReason = invitationCodeRequired ? 'invitation_code' : 'activation_required';
  return { invitationCodeRequired, activationWaitingReason };
}
