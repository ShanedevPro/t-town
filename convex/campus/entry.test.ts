import { academicFields, classifyVerifiedEmail, getCampusEntryRoute } from './entry';
import { reviewedRegistryFixture } from '../../shared/schoolRegistry.fixture';

describe('campus entry email classification', () => {
  test.each([
    ['alice@mails.tsinghua.edu.cn', 'thu_town', 'student'],
    ['prof@mail.tsinghua.edu.cn', 'thu_town', 'faculty_staff'],
    ['alum@tsinghua.org.cn', 'thu_town', 'alumni'],
  ])(
    'routes approved THU domain %s to full access in the shared campus',
    (email, homeUniversityId, affiliationType) => {
      expect(classifyVerifiedEmail(email, reviewedRegistryFixture)).toMatchObject({
        status: 'supported',
        homeUniversityId,
        campusId: 'thu_town',
        accessMode: 'full',
        affiliationType,
        recommendedNextScreen: 'campus_profile',
      });
    },
  );

  test.each([
    ['student@stu.pku.edu.cn', 'student'],
    ['alum@alumni.pku.edu.cn', 'alumni'],
  ])('routes approved PKU domain %s into the shared thu_town campus', (email, affiliationType) => {
    expect(classifyVerifiedEmail(email, reviewedRegistryFixture)).toMatchObject({
      status: 'supported',
      homeUniversityId: 'pku_town',
      campusId: 'thu_town',
      accessMode: 'full',
      affiliationType,
      availableDestinations: [{ campusId: 'thu_town', accessMode: 'full' }],
    });
  });

  test('marks a mixed-audience approved domain as mixed affiliation', () => {
    expect(classifyVerifiedEmail('teacher@pku.edu.cn', reviewedRegistryFixture)).toMatchObject({
      status: 'supported',
      homeUniversityId: 'pku_town',
      campusId: 'thu_town',
      affiliationType: 'mixed',
    });
  });

  test('keeps pending pku.org.cn rejected without granting campus access', () => {
    expect(classifyVerifiedEmail('old@pku.org.cn', reviewedRegistryFixture)).toMatchObject({
      status: 'rejected',
      homeUniversityId: null,
      campusId: null,
      accessMode: 'guest',
      affiliationType: null,
      availableDestinations: [],
      recommendedNextScreen: 'email_not_supported',
    });
  });

  test('fails closed for an approved domain when no registry is supplied', () => {
    expect(classifyVerifiedEmail('alice@mails.tsinghua.edu.cn')).toMatchObject({
      status: 'rejected',
      campusId: null,
      accessMode: 'guest',
      recommendedNextScreen: 'email_not_supported',
    });
  });

  test('rejects education domains that are not in the approved registry', () => {
    expect(
      classifyVerifiedEmail('new.student@example.edu', reviewedRegistryFixture),
    ).toMatchObject({
      status: 'rejected',
      accessMode: 'guest',
      homeUniversityId: null,
      availableDestinations: [],
      recommendedNextScreen: 'email_not_supported',
    });
  });

  test('rejects non-education domains from the product entry flow', () => {
    expect(classifyVerifiedEmail('person@gmail.com', reviewedRegistryFixture)).toMatchObject({
      status: 'rejected',
      recommendedNextScreen: 'email_not_supported',
    });
  });

  test.each(['@example.edu', 'user@@example.edu', 'user@x.edu.attacker.com', 'not-an-email'])(
    'rejects malformed or education-lookalike email %s',
    (email) => {
      expect(classifyVerifiedEmail(email, reviewedRegistryFixture)).toMatchObject({
        status: 'rejected',
        recommendedNextScreen: 'email_not_supported',
      });
    },
  );

  test('accepts Clerk test subaddresses on a supported campus domain', () => {
    expect(
      classifyVerifiedEmail('student+clerk_test@mails.tsinghua.edu.cn', reviewedRegistryFixture),
    ).toMatchObject({
      status: 'supported',
      campusId: 'thu_town',
      affiliationType: 'student',
    });
  });

  test('does not treat an unlisted subdomain as an approved campus mailbox domain', () => {
    expect(
      classifyVerifiedEmail('student@external.mails.tsinghua.edu.cn', reviewedRegistryFixture),
    ).toMatchObject({
      status: 'rejected',
      accessMode: 'guest',
      campusId: null,
    });
  });

  test.each([
    'alum@mail.tsinghua.org.cn',
    'alum@external.tsinghua.org.cn',
  ])('does not confuse a mail host or arbitrary subdomain with the alumni email domain: %s', (email) => {
    expect(classifyVerifiedEmail(email, reviewedRegistryFixture)).toMatchObject({
      status: 'rejected',
      accessMode: 'guest',
      campusId: null,
    });
  });

  test('prefers profile creation before campus entry when no profile exists', () => {
    const classification = classifyVerifiedEmail(
      'alice@mails.tsinghua.edu.cn',
      reviewedRegistryFixture,
    );

    expect(getCampusEntryRoute({ classification, hasProfile: false })).toEqual({
      recommendedNextScreen: 'campus_profile',
      campusId: 'thu_town',
      accessMode: 'full',
    });
  });

  test('routes supported users to their full campus after profile creation', () => {
    const classification = classifyVerifiedEmail(
      'alice@mails.tsinghua.edu.cn',
      reviewedRegistryFixture,
    );

    expect(getCampusEntryRoute({ classification, hasProfile: true })).toEqual({
      recommendedNextScreen: 'game',
      campusId: 'thu_town',
      accessMode: 'full',
    });
  });

  test.each([false, true])(
    'routes rejected users to the unsupported-email screen regardless of profile state',
    (hasProfile) => {
      const classification = classifyVerifiedEmail(
        'new.student@example.edu',
        reviewedRegistryFixture,
      );

      expect(getCampusEntryRoute({ classification, hasProfile })).toMatchObject({
        recommendedNextScreen: 'email_not_supported',
        campusId: null,
        accessMode: 'guest',
      });
    },
  );
});

describe('academic fields', () => {
  test('uses English canonical ids with official Chinese discipline codes', () => {
    expect(academicFields.map((field) => [field.id, field.officialCode])).toEqual([
      ['unspecified', ''],
      ['philosophy', '01'],
      ['economics', '02'],
      ['law', '03'],
      ['education', '04'],
      ['literature', '05'],
      ['history', '06'],
      ['science', '07'],
      ['engineering', '08'],
      ['agriculture', '09'],
      ['medicine', '10'],
      ['management', '12'],
      ['arts', '13'],
      ['interdisciplinary', '14'],
    ]);
  });
});
