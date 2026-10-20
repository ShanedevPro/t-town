import type { Id } from '../_generated/dataModel';
import {
  declinesProposal,
  explicitlyRequestsDraft,
  selectProposalSources,
  validateProposalContent,
} from './proposalDrafts';
import { parsePrivateNpcDecision } from './privateNpcReply';
const id = (value: string) => value as Id<'campusNpcChatMessages'>;
const student = {
  _id: id('student'),
  author: 'student' as const,
  text: '请在考试周开放 1 间晚间自习室。',
};
test.each([
  '不要瞎编，帮我整理成议题：考试周开放一间自习室。',
  'Please draft my proposal with no invented statistics: open one study room.',
])('keeps a grounded drafting request eligible: %s', (text) => {
  expect(declinesProposal(text)).toBe(false);
  expect(explicitlyRequestsDraft(text)).toBe(true);
  expect(selectProposalSources([{ ...student, text }], ['student'])).toHaveLength(1);
});
test('accepts only bounded, enabled draft tools without contradictory side effects', () => {
  const decision = {
    draftIssue: { sourceMessageIds: ['student'] },
    reply: '整理好啦，先给你看看。',
  };
  expect(parsePrivateNpcDecision(JSON.stringify(decision), true, true).kind).toBe('draft');
  expect(() => parsePrivateNpcDecision(JSON.stringify(decision), true, false)).toThrow();
  for (const extra of [{ endConversation: true }, { searchQuery: 'news' }, { stickerId: 'x' }])
    expect(() =>
      parsePrivateNpcDecision(JSON.stringify({ ...decision, ...extra }), true, true),
    ).toThrow();
});
test.each([
  '只是吐槽，不要整理成议题',
  '别提议了，今天只想闲聊',
  'Just venting, no proposal please',
  "Don't draft this.",
])('respects explicit declines: %s', (text) => {
  expect(declinesProposal(text)).toBe(true);
  expect(explicitlyRequestsDraft(text)).toBe(false);
  expect(() => selectProposalSources([{ ...student, text }], ['student'])).toThrow();
});
test('requires the latest student request and prevents selecting foreign or unsupported NPC-only content', () => {
  expect(selectProposalSources([student], ['student'])).toEqual([student]);
  expect(() => selectProposalSources([student], ['foreign'])).toThrow();
  expect(() => selectProposalSources([student], ['student', 'student'])).toThrow();
  const npc = { _id: id('npc'), author: 'npc' as const, text: 'How about two rooms?' };
  expect(() => selectProposalSources([student, npc], ['student', 'npc'])).toThrow();
  expect(explicitlyRequestsDraft('帮我整理成议题吧')).toBe(true);
});
test('rejects invented numbers and categories while preserving grounded suggestions', () => {
  const draft = {
    title: '考试周晚间自习室',
    description: '建议在考试周开放 1 间晚间自习室。',
    category: 'student_life',
  };
  expect(validateProposalContent(draft, [student])).toEqual(draft);
  expect(() =>
    validateProposalContent({ ...draft, description: '预计 90% 的同学支持。' }, [student]),
  ).toThrow('unsupported number');
  expect(() => validateProposalContent({ ...draft, category: 'invented' }, [student])).toThrow();
});
