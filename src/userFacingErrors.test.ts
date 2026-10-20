import { toUserFacingError } from './userFacingErrors';

describe('user-facing errors', () => {
  test.each(['en', 'zh'] as const)('duplicate-account errors are safe and localized in %s', (language) => {
    const result = toUserFacingError({ data: { code: 'ACCOUNT_ALREADY_REGISTERED', message: 'private details' } }, {
      fallback: 'Failed', language,
    });
    expect(result).toMatchObject({ code: 'ACCOUNT_ALREADY_REGISTERED', source: 'structured' });
    expect(result.message).toBe(language === 'zh' ? '该邮箱已注册，请登录。' : 'This email is already registered. Please log in.');
    expect(result.message).not.toContain('private');
  });
  test('shows a refresh instruction for a campus cutover error', () => {
    expect(
      toUserFacingError(
        { data: { code: 'CAMPUS_CLIENT_REFRESH_REQUIRED' } },
        {
          fallback: 'Unable to enter campus.',
          language: 'en',
        },
      ).message,
    ).toContain('Refresh this page');
  });
  test('uses the calling context fallback for an ordinary Error', () => {
    expect(
      toUserFacingError(new Error('Database record missing: secret-row-id'), {
        fallback: 'Unable to publish this issue.',
        language: 'en',
      }),
    ).toEqual({
      code: 'UNKNOWN',
      message: 'Unable to publish this issue.',
      source: 'fallback',
    });
  });

  test.each([
    '[CONVEX M(campus:vote)] Server Error',
    '[Request ID: 12abc] Server Error',
    'Uncaught ConvexError: private failure Called by client',
  ])('does not expose a Convex wrapper: %s', (message) => {
    const result = toUserFacingError(new Error(message), {
      fallback: '投票失败，请重试。',
      language: 'zh-CN',
    });
    expect(result).toEqual({
      code: 'UNKNOWN',
      message: '投票失败，请重试。',
      source: 'fallback',
    });
    expect(result.message).not.toMatch(/CONVEX|Request ID|Called by client/i);
  });

  test('localizes an explicitly structured safe code without trusting its message', () => {
    expect(
      toUserFacingError(
        {
          data: {
            code: 'WORLD_FULL',
            message: '[CONVEX] internal capacity details Request ID: secret',
          },
        },
        {
          fallback: '进入校园失败。',
          language: 'zh',
        },
      ),
    ).toEqual({
      code: 'WORLD_FULL',
      message: '这个校园已有 8 人在线，请等待有人离开后重试。',
      source: 'structured',
    });
  });

  test('supports typed client errors with a direct safe code', () => {
    const error = Object.assign(new Error('engine internals'), {
      code: 'QUERY_WAIT_TIMEOUT',
    });
    expect(
      toUserFacingError(error, {
        fallback: 'Movement failed.',
        language: 'en',
      }),
    ).toMatchObject({
      code: 'QUERY_WAIT_TIMEOUT',
      message: 'The campus is responding slowly. Check the current status before retrying.',
      source: 'structured',
    });
  });

  test('recovers only an allowlisted code from a wrapped Convex error message', () => {
    expect(
      toUserFacingError(
        new Error(
          '[CONVEX A(campusIssueDrafts:draftIssueFromConversation)] ' +
            '{code: "ai_timeout", message: "private provider details"} Called by client',
        ),
        {
          fallback: 'Unable to organize this issue.',
          language: 'zh',
        },
      ),
    ).toEqual({
      code: 'ai_timeout',
      message: 'AI 响应时间过长，请重试。',
      source: 'structured',
    });
  });

  test('does not recover a code from an ordinary error message', () => {
    expect(
      toUserFacingError(new Error('{code: "ai_timeout"} unrelated client failure'), {
        fallback: 'Unable to complete the action.',
        language: 'en',
      }),
    ).toMatchObject({
      code: 'UNKNOWN',
      message: 'Unable to complete the action.',
      source: 'fallback',
    });
  });

  test('localizes an exact allowlisted Convex business error', () => {
    expect(
      toUserFacingError(
        { data: 'Daily issue limit reached.' },
        {
          fallback: '发布议题失败。',
          language: 'zh',
        },
      ),
    ).toEqual({
      code: 'ISSUE_LIMIT',
      message: '今天发布议题的次数已用完。',
      source: 'allowlisted',
    });
  });

  test('does not expose an unknown or wrapped data string', () => {
    for (const data of [
      'Database record missing: private-id',
      '[CONVEX A(campus:action)] Request ID: secret Called by client',
    ]) {
      expect(
        toUserFacingError(
          { data },
          {
            fallback: 'Unable to complete the action.',
            language: 'en',
          },
        ),
      ).toMatchObject({
        code: 'UNKNOWN',
        message: 'Unable to complete the action.',
        source: 'fallback',
      });
    }
  });

  test('sanitizes an unsafe fallback rather than leaking it', () => {
    expect(
      toUserFacingError(undefined, {
        fallback: '[CONVEX M(secret)] Request ID: private',
        language: 'zh',
      }).message,
    ).toBe('暂时无法完成这个操作，请重试。');
  });
});
