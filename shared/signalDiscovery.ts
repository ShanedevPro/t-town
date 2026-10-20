import type { Id } from '../convex/_generated/dataModel';

export const SIGNAL_INTRO_MAX = 180;
export const SIGNAL_INTERESTS_MAX = 120;
export const SIGNAL_GREETING_MAX = 120;
export const SIGNAL_MESSAGE_MAX = 500;
export const SIGNAL_DAY = 86_400_000;
export type SignalDailyAllowance = {
  dateKey: string;
  resetsAt: number;
  skips: { used: number; limit: number; remaining: number };
  interests: { used: number; limit: number; remaining: number };
};

/** Display text stays user-authored. Normalized keys are only used for matching. */
export function interestKey(value: string) {
  return value.normalize('NFKC').trim().replace(/\s+/g, ' ').toLocaleLowerCase();
}
export function parseSignalInterests(value: string): string[] {
  if ([...value].length > SIGNAL_INTERESTS_MAX) throw new Error('interests_too_long');
  const seen = new Set<string>();
  return value
    .split(/[,，\n]/u)
    .map((tag) => tag.trim().replace(/\s+/g, ' '))
    .filter((tag) => {
      if (!tag) return false;
      if (/[\p{Cc}]/u.test(tag) || [...tag].length > 24) throw new Error('interest_too_long');
      const key = interestKey(tag);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
}
export type SignalIdentity = {
  nickname: string;
  avatar: string;
  portraitPresetId?: string;
  portraitUrl?: string;
  universityId: string;
  universityName: string;
};
export type SignalCard = {
  signalId: Id<'campusSocialSignals'>;
  profile: SignalIdentity;
  introduction: string;
  interests: string[];
  status: 'draft' | 'active' | 'paused';
  visibility: 'visible' | 'pending_review' | 'hidden';
  published: boolean;
  deleted: boolean;
  updatedAt: number;
};
export type SignalResponse = {
  threadId: Id<'campusSocialThreads'>;
  incoming: boolean;
  profile: SignalIdentity;
  introduction: string;
  interests: string[];
  greeting: string | null;
  canGreet: boolean;
  status: 'pending' | 'active' | 'declined' | 'withdrawn' | 'expired' | 'closed' | 'blocked';
  createdAt: number;
  lastMessageAt: number;
  latestMessage: string | null;
  unread: boolean;
  /** Unseen connection/request activity, independent of unread chat messages. */
  responseUnread?: boolean;
};
export type SignalUniversity = { id: string; name: string };
