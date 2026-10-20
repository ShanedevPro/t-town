import { getVerifiedClerkEmail } from './clerkIdentity';

describe('Clerk email extraction', () => {
  test('prefers a verified secondary email over an unverified primary email', () => {
    expect(
      getVerifiedClerkEmail({
        primaryEmailAddress: {
          emailAddress: 'primary@example.com',
          verification: { status: 'unverified' },
        },
        emailAddresses: [
          {
            emailAddress: 'ada@mails.tsinghua.edu.cn',
            verification: { status: 'verified' },
          },
        ],
      }),
    ).toBe('ada@mails.tsinghua.edu.cn');
  });

  test('returns null when no verified email is available yet', () => {
    expect(
      getVerifiedClerkEmail({
        primaryEmailAddress: {
          emailAddress: 'primary@example.com',
          verification: { status: 'unverified' },
        },
        emailAddresses: [
          {
            emailAddress: 'backup@example.com',
            verification: { status: 'unverified' },
          },
        ],
      }),
    ).toBeNull();
  });
});
