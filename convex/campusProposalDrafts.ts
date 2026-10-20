import { isGovernanceRetired, assertGovernanceActive } from './campus/governanceRetirement';
import { ConvexError, v } from 'convex/values';
import { mutation, query, type MutationCtx } from './_generated/server';
import type { Doc } from './_generated/dataModel';
import { campusIdentityArgValidators, requireInvitedCampusActor } from './campus/identity';
import {
  selectProposalSources,
  validateProposalContent,
  type ProposalContent,
} from './campus/proposalDrafts';
import { requireGovernanceNpcForUniversity } from './campus/npcs';

export const listForSession = query({
  args: { sessionId: v.id('campusNpcChatSessions'), ...campusIdentityArgValidators },
  handler: async (ctx, args) => {
    const actor = await requireInvitedCampusActor(ctx, args);
    const session = await ctx.db.get(args.sessionId);
    if (
      !session ||
      session.studentToken !== actor.tokenIdentifier ||
      session.universityId !== actor.universityId
    )
      throw new ConvexError('Conversation not found.');
    if (isGovernanceRetired()) return [];
    const drafts = await ctx.db
      .query('campusProposalDrafts')
      .withIndex('bySession', (q) => q.eq('sessionId', session._id))
      .order('desc')
      .take(20);
    return drafts.map((draft) => ({
      _id: draft._id,
      turnId: draft.turnId,
      title: draft.title,
      description: draft.description,
      category: draft.category,
      status: draft.status,
      sourceDraftId: draft._id,
      sourceSessionId: draft.sessionId,
      sourceExcerpts: draft.sourceExcerpts,
      sponsorNpcName: draft.npcName,
      sponsorNpcRole: draft.npcRole,
      language: draft.language,
      issueId: draft.issueId,
    }));
  },
});

export const dismiss = mutation({
  args: { draftId: v.id('campusProposalDrafts'), ...campusIdentityArgValidators },
  handler: async (ctx, args) => {
    const actor = await requireInvitedCampusActor(ctx, args);
    const draft = await ctx.db.get(args.draftId);
    if (
      !draft ||
      draft.studentToken !== actor.tokenIdentifier ||
      draft.universityId !== actor.universityId
    )
      throw new ConvexError('Draft not found.');
    if (draft.status === 'draft')
      await ctx.db.patch(draft._id, { status: 'dismissed', updatedAt: Date.now() });
  },
});

// Called in the SAME mutation as successful turn completion. No draft can survive a cancelled turn.
export async function storeCompletedTurnDraft(
  ctx: MutationCtx,
  session: Doc<'campusNpcChatSessions'>,
  turn: Doc<'campusNpcChatTurns'>,
  content: ProposalContent,
) {
  assertGovernanceActive();
  const previous = await ctx.db
    .query('campusProposalDrafts')
    .withIndex('byTurn', (q) => q.eq('turnId', turn._id))
    .unique();
  if (previous) return previous._id;
  const activeDrafts = await ctx.db
    .query('campusProposalDrafts')
    .withIndex('bySession', (q) => q.eq('sessionId', session._id))
    .order('desc')
    .take(20);
  if (activeDrafts.some((draft) => draft.status === 'draft'))
    throw new ConvexError('Review the existing draft first.');
  if (turn.status !== 'pending' || session.status !== 'active')
    throw new ConvexError('Conversation is no longer active.');
  const messages = await ctx.db
    .query('campusNpcChatMessages')
    .withIndex('universitySession', (q) =>
      q.eq('universityId', session.universityId).eq('sessionId', session._id),
    )
    .order('desc')
    .take(12);
  const sources = selectProposalSources(messages.reverse(), content.sourceMessageIds);
  const valid = validateProposalContent(content, sources);
  const npc = requireGovernanceNpcForUniversity(session.universityId, session.npcRole);
  return await ctx.db.insert('campusProposalDrafts', {
    universityId: session.universityId,
    studentToken: session.studentToken,
    sessionId: session._id,
    turnId: turn._id,
    ...valid,
    sourceMessageIds: content.sourceMessageIds,
    sourceExcerpts: sources.map((source) => ({ author: source.author, text: source.text })),
    npcName: npc.name,
    npcRole: npc.role,
    language: session.preferredLanguage,
    status: 'draft',
    createdAt: Date.now(),
    updatedAt: Date.now(),
  });
}
