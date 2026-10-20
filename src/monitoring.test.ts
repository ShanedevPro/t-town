import { buildFrontendErrorPayload } from './monitoring';

describe('frontend monitoring privacy boundary', () => {
  test('reports an allowlisted code without sending the raw error message', () => {
    const error = Object.assign(new Error('private NPC chat: student@example.edu'), {
      code: 'ai_timeout',
    });
    const payload = buildFrontendErrorPayload('npc-issue-draft', error, '/ai-town/private/123');
    expect(payload).toMatchObject({
      scope: 'npc-issue-draft',
      name: 'Error',
      code: 'ai_timeout',
      path: '/ai-town',
    });
    expect(JSON.stringify(payload)).not.toContain('private NPC chat');
    expect(JSON.stringify(payload)).not.toContain('student@example.edu');
  });

  test('collapses unknown codes, custom names, scopes and paths', () => {
    const error = Object.assign(new Error('secret'), {
      name: 'PrivateUserRecord',
      code: 'student_123456',
    });
    expect(buildFrontendErrorPayload('student@example.edu', error, '/profile/user_123')).toMatchObject({
      scope: 'unknown',
      name: 'Error',
      code: 'UNEXPECTED_ERROR',
      path: '/',
    });
  });
});
