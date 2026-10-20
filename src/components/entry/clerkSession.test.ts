import { resolveClerkEntrySession } from './clerkSession';

describe('Clerk entry session resolution', () => {
  test('continues a verified supported Clerk email into the product entry flow', () => {
    expect(
      resolveClerkEntrySession({
        id: 'user_123',
        emailAddresses: [
          {
            emailAddress: 'Ada@Mails.Tsinghua.Edu.Cn',
            verification: { status: 'verified' },
          },
        ],
      }),
    ).toEqual({
      status: 'ready',
      email: 'ada@mails.tsinghua.edu.cn',
      tokenIdentifier: 'user_123',
    });
  });

  test('keeps waiting when Clerk has no verified email yet', () => {
    expect(
      resolveClerkEntrySession({
        id: 'user_123',
        emailAddresses: [
          {
            emailAddress: 'ada@mails.tsinghua.edu.cn',
            verification: { status: 'unverified' },
          },
        ],
      }),
    ).toEqual({ status: 'waiting' });
  });

  test('forwards verified emails to authoritative server admission checking', () => {
    expect(
      resolveClerkEntrySession({
        id: 'user_123',
        emailAddresses: [
          {
            emailAddress: 'person@gmail.com',
            verification: { status: 'verified' },
          },
        ],
      }),
    ).toEqual({
      status: 'ready',
      email: 'person@gmail.com',
      tokenIdentifier: 'user_123',
    });
  });
});

test('candidate mode accepts verified personal emails but still waits for verification', () => {
  const candidate = {
    id: 'user_candidate',
    emailAddresses: [{ emailAddress: 'fixture@example.com', verification: { status: 'verified' } }],
  };
  expect(resolveClerkEntrySession(candidate, true)).toMatchObject({
    status: 'ready',
    email: 'fixture@example.com',
  });
  candidate.emailAddresses[0].verification.status = 'unverified';
  expect(resolveClerkEntrySession(candidate, true)).toEqual({ status: 'waiting' });
});
