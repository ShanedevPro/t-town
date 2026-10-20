import {
  isConversationLanguage,
  type ConversationLanguage,
} from '../util/conversationLanguage';

export const issueStatuses = ['active', 'council', 'resolved'] as const;
export const issueVoteTypes = ['support', 'oppose'] as const;

export type IssueStatus = (typeof issueStatuses)[number];
export type IssueVoteType = (typeof issueVoteTypes)[number];

export type CampusIssueInput = {
  title: string;
  description: string;
  category: string;
  sponsorNpcName?: string;
  sponsorNpcRole?: string;
  sourceConversationId?: string;
  language?: ConversationLanguage;
};

export type CampusIssueProfileSnapshot = {
  nickname: string;
  schoolOrDepartment: string;
  residentialCollege: string;
  disciplineFaction: string;
};

export type CampusIssueDraft = {
  universityId: string;
  title: string;
  description: string;
  category: string;
  authorTokenIdentifier: string;
  authorPlayerId?: string;
  authorNickname: string;
  authorSchoolOrDepartment: string;
  authorResidentialCollege: string;
  authorDisciplineFaction: string;
  sponsorNpcName?: string;
  sponsorNpcRole?: string;
  sourceConversationId?: string;
  language?: ConversationLanguage;
  supportCount: number;
  opposeCount: number;
  status: IssueStatus;
  visibility: 'visible' | 'hidden';
  createdAt: number;
  updatedAt: number;
};

export function validateCampusIssueInput(input: CampusIssueInput): CampusIssueInput {
  const title = input.title.trim();
  const description = input.description.trim();
  const category = input.category.trim() || 'general';

  if (!title) {
    throw new Error('Title is required');
  }
  if (title.length > 80) {
    throw new Error('Title must be 80 characters or fewer');
  }
  if (!description) {
    throw new Error('Description is required');
  }
  if (description.length > 600) {
    throw new Error('Description must be 600 characters or fewer');
  }
  if (category.length > 40) {
    throw new Error('Category must be 40 characters or fewer');
  }

  return {
    title,
    description,
    category,
    ...(input.sponsorNpcName?.trim() ? { sponsorNpcName: input.sponsorNpcName.trim() } : {}),
    ...(input.sponsorNpcRole?.trim() ? { sponsorNpcRole: input.sponsorNpcRole.trim() } : {}),
    ...(input.sourceConversationId?.trim()
      ? { sourceConversationId: input.sourceConversationId.trim() }
      : {}),
    ...(isConversationLanguage(input.language) ? { language: input.language } : {}),
  };
}

export function buildCampusIssueDraft({
  input,
  universityId,
  tokenIdentifier,
  authorPlayerId,
  profile,
  now,
}: {
  input: CampusIssueInput;
  universityId: string;
  tokenIdentifier: string;
  authorPlayerId?: string;
  profile: CampusIssueProfileSnapshot;
  now: number;
}): CampusIssueDraft {
  const validatedInput = validateCampusIssueInput(input);

  return {
    universityId,
    ...validatedInput,
    authorTokenIdentifier: tokenIdentifier,
    authorPlayerId,
    authorNickname: profile.nickname,
    authorSchoolOrDepartment: profile.schoolOrDepartment,
    authorResidentialCollege: profile.residentialCollege,
    authorDisciplineFaction: profile.disciplineFaction,
    supportCount: 0,
    opposeCount: 0,
    status: 'active',
    visibility: 'visible',
    createdAt: now,
    updatedAt: now,
  };
}

export function isVisibleIssue(issue: { visibility?: 'visible' | 'hidden' }) {
  return issue.visibility !== 'hidden';
}

export function sortActiveIssues<T extends { supportCount: number; createdAt: number }>(
  issues: readonly T[],
): T[] {
  return [...issues].sort((a, b) => b.supportCount - a.supportCount || b.createdAt - a.createdAt);
}

export function assertCanVote(existingVote: { voteType: string } | null) {
  if (existingVote) {
    throw new Error('You have already voted on this issue.');
  }
}

export function applyIssueVote(
  issue: { supportCount: number; opposeCount: number },
  voteType: IssueVoteType,
) {
  if (voteType === 'support') {
    return {
      supportCount: issue.supportCount + 1,
      opposeCount: issue.opposeCount,
    };
  }

  return {
    supportCount: issue.supportCount,
    opposeCount: issue.opposeCount + 1,
  };
}
