import type { DatabaseReader } from '../_generated/server';
import type { Doc, Id } from '../_generated/dataModel';
import { BATCH_ID, PAYLOAD_SHA256, TOKEN_PREFIX } from './content';

export async function availablePresetAuthor(
  db: DatabaseReader, student: Doc<'studentProfiles'>, signalId?: Id<'campusSocialSignals'>,
) {
  if (!signalId || !student.tokenIdentifier.startsWith(TOKEN_PREFIX) ||
    student.townId !== 'ttown' || student.universityId !== 'thu_town' || student.verifiedEmail) return false;
  const batch = await db.query('productionStarterBatches').withIndex('byBatch', q => q.eq('batchId', BATCH_ID)).unique();
  if (!batch || batch.state !== 'active' || batch.payloadSha256 !== PAYLOAD_SHA256) return false;
  const owner = batch.authors.find(a => a.token === student.tokenIdentifier &&
    a.profileId === student._id && a.cardId === signalId && a.schoolId === student.homeUniversityId);
  if (!owner) return false;
  const [card, deletion] = await Promise.all([
    db.get(signalId),
    db.query('campusAccountDeletionJobs').withIndex('byTokenIdentifier', q => q.eq('tokenIdentifier', owner.token)).first(),
  ]);
  return Boolean(card && card.ownerTokenIdentifier === owner.token && card.townId === 'ttown' &&
    card.allianceId === 'ttown' && card.universityId === 'thu_town' && card.homeUniversityId === owner.schoolId &&
    card.schemaVersion === 3 && card.status === 'active' && card.visibility === 'visible' &&
    card.publishedAt && !card.deletedAt && !deletion);
}
