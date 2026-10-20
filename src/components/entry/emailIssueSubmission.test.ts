import { jest } from '@jest/globals';
import { resolveEmailIssueUrl, submitEmailIssue } from './emailIssueSubmission';

const input = {
  universityId: 'thu_town',
  domain: 'missing.tsinghua.edu.cn',
  note: '',
  locale: 'zh' as const,
  requestId: 'b1bb14a1-9abc-4123-9abc-012345678901',
};
afterEach(() => jest.restoreAllMocks());
test('resolves local, hosted Convex and self-hosted endpoints without credentials or query', () => {
  expect(resolveEmailIssueUrl({ convexUrl: 'http://127.0.0.1:3210' })).toBe(
    'http://127.0.0.1:3211/api/registration/email-issues',
  );
  expect(resolveEmailIssueUrl({ convexUrl: 'https://test.convex.cloud' })).toBe(
    'https://test.convex.site/api/registration/email-issues',
  );
  expect(
    resolveEmailIssueUrl({ explicitUrl: 'https://backend.example.com/api/beta/applications' }),
  ).toBe('https://backend.example.com/api/registration/email-issues');
  expect(() =>
    resolveEmailIssueUrl({ explicitUrl: 'https://user:pass@backend.example.com' }),
  ).toThrow();
});
test('requires a server acknowledgement and sends domain-only normalized payload', async () => {
  const fetchMock = jest
    .spyOn(globalThis, 'fetch')
    .mockResolvedValue(
      new Response(JSON.stringify({ accepted: true, receiptId: 'receipt-test' }), { status: 202 }),
    );
  expect(await submitEmailIssue('https://backend.example.com/api', input)).toBe('receipt-test');
  const sent = fetchMock.mock.calls[0][1];
  expect(sent?.credentials).toBe('omit');
  expect(JSON.parse(sent?.body as string)).toEqual(input);
});
test.each([
  [202, { accepted: true }],
  [200, { accepted: false, receiptId: 'no' }],
  [503, { error: 'unavailable' }],
  [429, { error: 'rate_limited' }],
])('does not show success for status %s without a valid receipt', async (status, payload) => {
  jest
    .spyOn(globalThis, 'fetch')
    .mockResolvedValue(new Response(JSON.stringify(payload), { status }));
  await expect(submitEmailIssue('https://backend.example.com/api', input)).rejects.toMatchObject({
    reason: status === 429 ? 'rate_limited' : 'failed',
  });
});
