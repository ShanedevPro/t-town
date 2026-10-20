import { ConvexError } from 'convex/values';
import type { DatabaseReader, DatabaseWriter } from '../_generated/server';
import { SIGNAL_DAY, type SignalDailyAllowance } from '../../shared/signalDiscovery';

type Actor = { allianceId: string; tokenIdentifier: string; townId?: 'ttown' };
const OFFSET = 8 * 60 * 60 * 1000;
function configuredLimit(value: string | undefined, fallback: number, max: number) {
  const parsed = Number(value);
  return value?.trim() && Number.isInteger(parsed) && parsed >= 0 && parsed <= max ? parsed : fallback;
}
export async function discoveryAllowance(db: DatabaseReader, actor: Actor, now: number): Promise<SignalDailyAllowance> {
  const dateKey = new Date(now + OFFSET).toISOString().slice(0, 10);
  const row = await dailyRow(db, actor, dateKey);
  const counter = (used: number, limit: number) => ({ used, limit, remaining: Math.max(0, limit - used) });
  return {
    dateKey,
    resetsAt: (Math.floor((now + OFFSET) / SIGNAL_DAY) + 1) * SIGNAL_DAY - OFFSET,
    skips: counter(row?.discoverySkipAttempts ?? 0, configuredLimit(process.env.TTOWN_DISCOVERY_DAILY_SKIP_LIMIT, 10, 500)),
    interests: counter(row?.responseAttempts ?? 0, configuredLimit(process.env.TTOWN_DISCOVERY_DAILY_INTEREST_LIMIT, 3, 100)),
  };
}
function dailyRow(db: DatabaseReader, actor: Actor, dateKey: string) {
  return db.query('campusSocialDailyLimits').withIndex('byActorDay', q =>
    q.eq('allianceId', actor.allianceId).eq('tokenIdentifier', actor.tokenIdentifier).eq('dateKey', dateKey)).unique();
}
export async function reserveDiscoveryAllowance(db: DatabaseWriter, actor: Actor, kind: 'skip' | 'interest', now: number) {
  const allowance = await discoveryAllowance(db, actor, now);
  if ((kind === 'skip' ? allowance.skips : allowance.interests).remaining === 0)
    throw new ConvexError({ code: kind === 'skip' ? 'DAILY_SKIP_LIMIT' : 'DAILY_INTEREST_LIMIT' });
  const row = await dailyRow(db, actor, allowance.dateKey);
  const field = kind === 'skip' ? 'discoverySkipAttempts' : 'responseAttempts';
  if (row) await db.patch(row._id, { [field]: (row[field] ?? 0) + 1, updatedAt: now });
  else await db.insert('campusSocialDailyLimits', {
    allianceId: actor.allianceId, townId: actor.townId, tokenIdentifier: actor.tokenIdentifier,
    dateKey: allowance.dateKey, signalUpdateAttempts: 0, reportAttempts: 0,
    responseAttempts: kind === 'interest' ? 1 : 0, discoverySkipAttempts: kind === 'skip' ? 1 : 0,
    createdAt: now, updatedAt: now,
  });
}
