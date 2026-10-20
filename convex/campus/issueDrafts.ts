import type {
  GovernanceNpcDescription,
  GovernanceNpcRole,
} from '../../data/governanceNpcs';
import type { Id } from '../_generated/dataModel';
import { councilIssueCategories, type CouncilIssueCategory } from './council';
import { validateCampusIssueInput } from './issues';
import {
  isConversationLanguage,
  type ConversationLanguage,
} from '../util/conversationLanguage';
import { getGovernanceNpcDescriptionsForUniversity } from './npcs';
import { DEFAULT_UNIVERSITY_ID } from './config';
import { parseLlmJsonObject } from '../util/llmJson';

export type IssueSponsorIdentityInput = {
  sponsorNpcName: string;
  sponsorNpcRole: string;
  universityId?: string;
};

export type IssueSponsorInput = IssueSponsorIdentityInput & {
  sourceSessionId: Id<'campusNpcChatSessions'>;
  language?: ConversationLanguage;
};

export type IssueSponsorSnapshot = {
  sponsorNpcName: string;
  sponsorNpcRole: GovernanceNpcRole;
  sourceSessionId: Id<'campusNpcChatSessions'>;
};

export type NpcIssueDraft = {
  title: string;
  description: string;
  category: CouncilIssueCategory;
  language?: ConversationLanguage;
} & IssueSponsorSnapshot;

export function validateIssueSponsor(input: IssueSponsorIdentityInput): GovernanceNpcDescription {
  const sponsorNpcName = input.sponsorNpcName.trim();
  const sponsorNpcRole = input.sponsorNpcRole.trim();
  const sponsor = getGovernanceNpcDescriptionsForUniversity(
    input.universityId ?? DEFAULT_UNIVERSITY_ID,
  ).find((description) => description.role === sponsorNpcRole);
  if (!sponsor) {
    throw new Error(`Issue sponsor role ${sponsorNpcRole} is not available for this campus.`);
  }
  // Names are display snapshots and may change between releases. The stable campus
  // role determines the authoritative NPC and its current display name.
  void sponsorNpcName;
  return sponsor;
}

export function normalizeIssueSponsor(input: {
  sponsorNpcName?: string;
  sponsorNpcRole?: string;
  sourceSessionId?: Id<'campusNpcChatSessions'>;
  universityId?: string;
}): IssueSponsorSnapshot | undefined {
  const sponsorNpcName = input.sponsorNpcName?.trim();
  const sponsorNpcRole = input.sponsorNpcRole?.trim();
  const sourceSessionId = input.sourceSessionId;

  if (!sponsorNpcName && !sponsorNpcRole && !sourceSessionId) {
    return undefined;
  }
  if (!sponsorNpcName || !sponsorNpcRole || !sourceSessionId) {
    throw new Error('Issue sponsor requires an NPC and its private conversation.');
  }

  const sponsor = validateIssueSponsor({
    sponsorNpcName,
    sponsorNpcRole,
    universityId: input.universityId,
  });
  return {
    sponsorNpcName: sponsor.name,
    sponsorNpcRole: sponsor.role,
    sourceSessionId,
  };
}

export function requireIssueConversationSource(input: {
  sponsorNpcName?: string;
  sponsorNpcRole?: string;
  sourceSessionId?: Id<'campusNpcChatSessions'>;
  universityId?: string;
}): IssueSponsorSnapshot {
  const sponsor = normalizeIssueSponsor(input);
  if (!sponsor?.sourceSessionId) {
    throw new Error('Issues must be drafted from an NPC conversation.');
  }
  return sponsor;
}

export function parseIssueDraftContent(
  content: string,
  sponsorInput: IssueSponsorInput,
): NpcIssueDraft | null {
  const sponsor = normalizeIssueSponsor(sponsorInput);
  if (!sponsor) {
    return null;
  }

  let parsed: unknown;
  try {
    parsed = parseLlmJsonObject(content);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== 'object') {
    return null;
  }

  const candidate = parsed as {
    title?: unknown;
    description?: unknown;
    category?: unknown;
  };
  if (typeof candidate.title !== 'string' || typeof candidate.description !== 'string') {
    return null;
  }

  if (typeof candidate.category !== 'string' || !isCouncilIssueCategory(candidate.category)) {
    return null;
  }

  try {
    const issue = validateCampusIssueInput({
      title: candidate.title,
      description: candidate.description,
      category: candidate.category,
    });
    return {
      ...issue,
      category: issue.category as CouncilIssueCategory,
      ...sponsor,
      ...(isConversationLanguage(sponsorInput.language) ? { language: sponsorInput.language } : {}),
    };
  } catch {
    return null;
  }
}

function isCouncilIssueCategory(value: string): value is CouncilIssueCategory {
  return councilIssueCategories.includes(value as CouncilIssueCategory);
}
