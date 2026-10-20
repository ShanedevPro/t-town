import type { Id } from '../convex/_generated/dataModel';

export type CampusIssueDraftInput = {
  title: string;
  description: string;
  category: string;
  sponsorNpcName?: string;
  sponsorNpcRole?: string;
  sourceSessionId?: Id<'campusNpcChatSessions'>;
  sourceDraftId?: Id<'campusProposalDrafts'>;
  language?: 'en' | 'zh';
};
