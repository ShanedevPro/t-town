import { buildCampusEntryState, buildCampusRequestRecord } from './entryState';
import { type CampusProfileRecord } from './campusProfile';
import { classifyVerifiedEmail } from './entry';
import { reviewedRegistryFixture } from '../../shared/schoolRegistry.fixture';

const profile: CampusProfileRecord = {
  tokenIdentifier: 'user_123',
  verifiedEmail: 'ada@mails.tsinghua.edu.cn',
  verifiedEmailDomain: 'mails.tsinghua.edu.cn',
  nickname: 'Ada',
  avatar: 'f1',
  homeUniversityId: 'thu_town',
  campusId: 'thu_town',
  affiliationType: 'student',
  stage: 'undergraduate',
  schoolOrDepartment: 'School of Computer Science',
  major: '',
  academicField: 'engineering',
  createdAt: 123,
  updatedAt: 123,
};

describe('campus entry state', () => {
  test('sends logged-out visitors to the landing screen', () => {
    expect(
      buildCampusEntryState({
        tokenIdentifier: null,
        verifiedEmail: null,
        profile: null,
      }),
    ).toMatchObject({
      isAuthenticated: false,
      recommendedNextScreen: 'landing',
      campusId: null,
      accessMode: 'guest',
    });
  });

  test('sends supported users without a profile to profile creation', () => {
    expect(
      buildCampusEntryState({
        tokenIdentifier: 'user_123',
        verifiedEmail: 'ada@mails.tsinghua.edu.cn',
        classification: classifyVerifiedEmail('ada@mails.tsinghua.edu.cn', reviewedRegistryFixture),
        profile: null,
      }),
    ).toMatchObject({
      isAuthenticated: true,
      recommendedNextScreen: 'campus_profile',
      campusId: 'thu_town',
      accessMode: 'full',
    });
  });

  test('hands supported users with a profile to the game shell', () => {
    expect(
      buildCampusEntryState({
        tokenIdentifier: 'user_123',
        verifiedEmail: 'ada@mails.tsinghua.edu.cn',
        classification: classifyVerifiedEmail('ada@mails.tsinghua.edu.cn', reviewedRegistryFixture),
        profile,
      }),
    ).toMatchObject({
      recommendedNextScreen: 'game',
      campusId: 'thu_town',
      accessMode: 'full',
      profile: { nickname: 'Ada' },
    });
  });

  test('routes supported uninvited accounts into their live campus as visitors', () => {
    expect(
      buildCampusEntryState({
        tokenIdentifier: 'user_123',
        verifiedEmail: 'ada@mails.tsinghua.edu.cn',
        classification: classifyVerifiedEmail('ada@mails.tsinghua.edu.cn', reviewedRegistryFixture),
        profile,
        inviteAccess: { allowed: false, status: 'not_invited' },
      }),
    ).toMatchObject({
      recommendedNextScreen: 'visitor',
      campusId: 'thu_town',
      accessMode: 'visitor',
      inviteStatus: 'not_invited',
      availableDestinations: [{ campusId: 'thu_town', accessMode: 'visitor' }],
    });
  });

  test.each(['expired', 'revoked'] as const)(
    'returns an %s protected account to visitor mode without exposing its profile as a player',
    (status) => {
      expect(
        buildCampusEntryState({
          tokenIdentifier: 'user_123',
          verifiedEmail: 'ada@mails.tsinghua.edu.cn',
          classification: classifyVerifiedEmail(
            'ada@mails.tsinghua.edu.cn',
            reviewedRegistryFixture,
          ),
          profile,
          inviteAccess: { allowed: false, status },
        }),
      ).toMatchObject({
        recommendedNextScreen: 'visitor',
        campusId: 'thu_town',
        accessMode: 'visitor',
        inviteStatus: status,
      });
    },
  );

  test('rejects unknown domains even when a legacy profile exists', () => {
    expect(
      buildCampusEntryState({
        tokenIdentifier: 'user_456',
        verifiedEmail: 'student@example.edu',
        profile: {
          ...profile,
          tokenIdentifier: 'user_456',
          verifiedEmail: 'student@example.edu',
          verifiedEmailDomain: 'example.edu',
          homeUniversityId: 'example',
          campusId: null,
        },
      }),
    ).toMatchObject({
      recommendedNextScreen: 'email_not_supported',
      campusId: null,
      accessMode: 'guest',
      availableDestinations: [],
    });
  });

  test('rejects unknown domains before profile creation', () => {
    expect(
      buildCampusEntryState({
        tokenIdentifier: 'user_789',
        verifiedEmail: 'new.student@example.edu',
        profile: null,
      }),
    ).toMatchObject({
      recommendedNextScreen: 'email_not_supported',
      campusId: null,
      accessMode: 'guest',
      availableDestinations: [],
    });
  });
});

describe('retired campus request records', () => {
  test.each(['student@example.edu', 'ada@mails.tsinghua.edu.cn', 'student@stu.pku.edu.cn'])(
    'does not infer school eligibility or create legacy requests from %s',
    (email) => {
      expect(() =>
        buildCampusRequestRecord({ tokenIdentifier: 'test', verifiedEmail: email, now: 456 }),
      ).toThrow('Education email is required');
    },
  );
});

test('fails closed without a supplied approved registry classification', () => {
  expect(
    buildCampusEntryState({
      tokenIdentifier: 'test',
      verifiedEmail: profile.verifiedEmail,
      profile,
    }),
  ).toMatchObject({
    recommendedNextScreen: 'email_not_supported',
    accessMode: 'guest',
    campusId: null,
  });
});

test('approved PKU uses the shared THU map while preserving its affiliation', () => {
  expect(
    buildCampusEntryState({
      tokenIdentifier: 'test',
      verifiedEmail: 'test@stu.pku.edu.cn',
      profile: null,
      classification: classifyVerifiedEmail('test@stu.pku.edu.cn', reviewedRegistryFixture),
    }),
  ).toMatchObject({
    recommendedNextScreen: 'campus_profile',
    campusId: 'thu_town',
    classification: { homeUniversityId: 'pku_town' },
  });
});
