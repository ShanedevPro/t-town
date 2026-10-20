import { jest } from '@jest/globals';
import {
  BetaApplicationSubmissionError,
  prepareBetaApplicationSubmission,
  resolveBetaApplicationApiUrl,
  submitBetaApplication,
  type BetaApplicationFormValues,
} from './betaApplication';

const formValues: BetaApplicationFormValues = {
  email: 'applicant@mails.tsinghua.edu.cn',
  departmentStage: '',
  wechatId: 'student_contact',
  motivation: '',
  featureInterests: ['npc_chat'],
  participationIntent: 'yes',
  privacyAccepted: true,
  website: '',
};

describe('retired student beta application form', () => {
  test.each(['applicant@mails.tsinghua.edu.cn', 'student@stu.pku.edu.cn', 'unknown@example.edu'])(
    'does not grant questionnaire eligibility from %s without live registry evidence',
    (email) => {
      expect(prepareBetaApplicationSubmission({ ...formValues, email })).toEqual({
        ok: false,
        error: 'entry.betaApplicationCampusEmailRequired',
      });
    },
  );
});

describe('beta application endpoint', () => {
  test('prefers an explicit HTTP action URL', () => {
    expect(
      resolveBetaApplicationApiUrl({
        explicitUrl: 'https://applications.example.com/api/beta/applications',
        convexUrl: 'https://ignored.convex.cloud',
      }),
    ).toBe('https://applications.example.com/api/beta/applications');
  });

  test('infers Convex Cloud and local HTTP action URLs', () => {
    expect(resolveBetaApplicationApiUrl({ convexUrl: 'https://demo.convex.cloud' })).toBe(
      'https://demo.convex.site/api/beta/applications',
    );
    expect(resolveBetaApplicationApiUrl({ convexUrl: 'http://127.0.0.1:3210' })).toBe(
      'http://127.0.0.1:3211/api/beta/applications',
    );
  });

  test('requires an explicit endpoint for custom self-hosted hosts', () => {
    expect(() => resolveBetaApplicationApiUrl({ convexUrl: 'https://convex.example.com' })).toThrow(
      'VITE_TTOWN_BETA_API_URL',
    );
  });

  test('maps response statuses to safe client-side reasons without exposing server text', async () => {
    const originalFetch = global.fetch;
    global.fetch = jest.fn(() =>
      Promise.resolve(
        new Response(JSON.stringify({ error: 'private server detail' }), { status: 429 }),
      ),
    ) as typeof fetch;
    try {
      await expect(
        submitBetaApplication('https://example.com/api/beta/applications', {} as never),
      ).rejects.toMatchObject<Partial<BetaApplicationSubmissionError>>({ reason: 'rate_limited' });
    } finally {
      global.fetch = originalFetch;
    }
  });
});
