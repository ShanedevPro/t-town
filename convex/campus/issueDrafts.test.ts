import {
  requireIssueConversationSource,
  normalizeIssueSponsor,
  parseIssueDraftContent,
  validateIssueSponsor,
} from './issueDrafts';
import type { Id } from '../_generated/dataModel';
import { THU_UNIVERSITY_ID } from './config';

describe('Campus Towns NPC issue drafts', () => {
  const sourceSessionId = 'chat-session-1' as Id<'campusNpcChatSessions'>;

  test('uses the stable sponsor role and treats the supplied name as a display snapshot', () => {
    expect(
      validateIssueSponsor({
        sponsorNpcName: 'Amara Ulrich',
        sponsorNpcRole: 'Student Development & Campus Life Officer',
      }),
    ).toMatchObject({
      name: 'Amara Ulrich',
      role: 'Student Development & Campus Life Officer',
    });

    expect(() =>
      validateIssueSponsor({
        sponsorNpcName: 'Amara Ulrich',
        sponsorNpcRole: 'Finance & Operations Officer',
      }),
    ).not.toThrow();

    expect(
      validateIssueSponsor({
        sponsorNpcName: 'A previous release name',
        sponsorNpcRole: 'President',
      }),
    ).toMatchObject({
      role: 'President',
    });

    expect(() =>
      validateIssueSponsor({
        sponsorNpcName: 'Unknown',
        sponsorNpcRole: 'Not a governance role',
      }),
    ).toThrow('is not available for this campus');
  });

  test('validates university-specific sponsor names', () => {
    expect(
      validateIssueSponsor({
        sponsorNpcName: 'Tessa Hua',
        sponsorNpcRole: 'President',
        universityId: THU_UNIVERSITY_ID,
      }),
    ).toMatchObject({
      name: 'Tessa Hua',
      role: 'President',
    });

    expect(
      normalizeIssueSponsor({
        sponsorNpcName: 'Tessa Hua',
        sponsorNpcRole: 'President',
        sourceSessionId,
        universityId: THU_UNIVERSITY_ID,
      }),
    ).toMatchObject({
      sponsorNpcName: 'Tessa Hua',
      sponsorNpcRole: 'President',
    });
  });

  test('requires issue publication to come from an NPC conversation source', () => {
    expect(() =>
      requireIssueConversationSource({
        sponsorNpcName: 'Amara Ulrich',
        sponsorNpcRole: 'Student Development & Campus Life Officer',
        sourceSessionId,
      }),
    ).not.toThrow();

    expect(() =>
      requireIssueConversationSource({
        sponsorNpcName: 'Amara Ulrich',
        sponsorNpcRole: 'Student Development & Campus Life Officer',
      }),
    ).toThrow('Issue sponsor requires an NPC and its private conversation.');

    expect(() =>
      requireIssueConversationSource({}),
    ).toThrow('Issues must be drafted from an NPC conversation.');
  });

  test('parses valid LLM issue drafts and clamps unsafe fields', () => {
    const draft = parseIssueDraftContent(
      JSON.stringify({
        title: '  Reduce dorm inspection pressure  ',
        description: '  Create a lighter inspection schedule during exam weeks.  ',
        category: 'student_life',
      }),
      {
        sponsorNpcName: 'Amara Ulrich',
        sponsorNpcRole: 'Student Development & Campus Life Officer',
        sourceSessionId,
        language: 'zh',
      },
    );

    expect(draft).toEqual({
      title: 'Reduce dorm inspection pressure',
      description: 'Create a lighter inspection schedule during exam weeks.',
      category: 'student_life',
      sponsorNpcName: 'Amara Ulrich',
      sponsorNpcRole: 'Student Development & Campus Life Officer',
      sourceSessionId,
      language: 'zh',
    });
  });

  test('accepts a fenced issue draft while preserving schema validation', () => {
    expect(
      parseIssueDraftContent(
        '```json\n{"title":"开放更多自习室","description":"考试周延长开放时间。","category":"academic"}\n```',
        {
          sponsorNpcName: 'Amara Ulrich',
          sponsorNpcRole: 'Student Development & Campus Life Officer',
          sourceSessionId,
        },
      ),
    ).toMatchObject({ title: '开放更多自习室', category: 'academic' });
  });

  test('rejects invalid LLM draft content so callers can fail without creating fake drafts', () => {
    expect(
      parseIssueDraftContent(
        JSON.stringify({
          title: '',
          description: 'Valid description',
          category: 'student_life',
        }),
        {
          sponsorNpcName: 'Amara Ulrich',
          sponsorNpcRole: 'Student Development & Campus Life Officer',
          sourceSessionId,
        },
      ),
    ).toBeNull();
  });

  test.each([undefined, 'not-a-category'])(
    'rejects missing or unknown AI category %s instead of silently changing it',
    (category) => {
      expect(
        parseIssueDraftContent(
          JSON.stringify({
            title: 'Valid title',
            description: 'Valid description',
            category,
          }),
          {
            sponsorNpcName: 'Amara Ulrich',
            sponsorNpcRole: 'Student Development & Campus Life Officer',
            sourceSessionId,
          },
        ),
      ).toBeNull();
    },
  );
});
