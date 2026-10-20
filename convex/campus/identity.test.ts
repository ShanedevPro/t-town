import {
  buildCampusActorFromEmail,
  parseAdminEmails,
  requireAdminUniversityScope,
  shouldAllowAnonymousIdentity,
  shouldAllowSimulatedIdentity,
} from './identity';
import { classifyVerifiedEmail } from './entry';
import { reviewedRegistryFixture } from '../../shared/schoolRegistry.fixture';
import { PKU_UNIVERSITY_ID, THU_UNIVERSITY_ID } from './config';

describe('campus identity', () => {
  test('maps an approved THU student classification to the shared thu_town runtime', () => {
    const actor = buildCampusActorFromEmail({
      tokenIdentifier: 'clerk:user_1',
      email: 'alice@mails.tsinghua.edu.cn',
      adminEmails: [],
      classification: classifyVerifiedEmail(
        'alice@mails.tsinghua.edu.cn',
        reviewedRegistryFixture,
      ),
    });

    expect(actor.universityId).toBe(THU_UNIVERSITY_ID);
    expect(actor.homeUniversityId).toBe('thu_town');
    expect(actor.affiliationType).toBe('student');
    expect(actor.verifiedEmail).toBe('alice@mails.tsinghua.edu.cn');
    expect(actor.isAdmin).toBe(false);
  });

  test('routes an approved PKU classification into the shared thu_town runtime', () => {
    const actor = buildCampusActorFromEmail({
      tokenIdentifier: 'clerk:user_2',
      email: 'bob@stu.pku.edu.cn',
      adminEmails: [],
      classification: classifyVerifiedEmail('bob@stu.pku.edu.cn', reviewedRegistryFixture),
    });

    expect(actor.universityId).toBe(THU_UNIVERSITY_ID);
    expect(actor.homeUniversityId).toBe(PKU_UNIVERSITY_ID);
    expect(actor.affiliationType).toBe('student');
  });

  test('does not build a campus actor for pending pku.org.cn accounts', () => {
    expect(() =>
      buildCampusActorFromEmail({
        tokenIdentifier: 'clerk:user_3',
        email: 'bob@pku.org.cn',
        adminEmails: [],
        classification: classifyVerifiedEmail('bob@pku.org.cn', reviewedRegistryFixture),
      }),
    ).toThrow('Use an approved, verified school email to enter T-Town.');
  });

  test('fails closed when no registry-backed classification is supplied', () => {
    expect(() =>
      buildCampusActorFromEmail({
        tokenIdentifier: 'clerk:user_4',
        email: 'alice@mails.tsinghua.edu.cn',
        adminEmails: [],
      }),
    ).toThrow('Use an approved, verified school email to enter T-Town.');
  });

  test('rejects unsupported email domains', () => {
    expect(() =>
      buildCampusActorFromEmail({
        tokenIdentifier: 'clerk:user_5',
        email: 'person@gmail.com',
        adminEmails: [],
        classification: classifyVerifiedEmail('person@gmail.com', reviewedRegistryFixture),
      }),
    ).toThrow('Use an approved, verified school email to enter T-Town.');
  });

  test('parses admin email list case-insensitively', () => {
    expect(parseAdminEmails('Root@Example.com, admin@pku.edu.cn')).toEqual([
      'root@example.com',
      'admin@pku.edu.cn',
    ]);
  });

  test('marks verified admin email as admin', () => {
    const actor = buildCampusActorFromEmail({
      tokenIdentifier: 'clerk:user_6',
      email: 'admin@mail.tsinghua.edu.cn',
      adminEmails: ['admin@mail.tsinghua.edu.cn'],
      classification: classifyVerifiedEmail(
        'admin@mail.tsinghua.edu.cn',
        reviewedRegistryFixture,
      ),
    });

    expect(actor.isAdmin).toBe(true);
  });

  test('admin scope is shared T-Town rather than school affiliation', () => {
    const admin = { universityId: THU_UNIVERSITY_ID };
    expect(requireAdminUniversityScope(admin)).toBe(THU_UNIVERSITY_ID);
    expect(requireAdminUniversityScope(admin, THU_UNIVERSITY_ID)).toBe(THU_UNIVERSITY_ID);
    expect(requireAdminUniversityScope(admin, PKU_UNIVERSITY_ID)).toBe(PKU_UNIVERSITY_ID);
  });

  test('development identity gates default to closed', () => {
    expect(shouldAllowSimulatedIdentity({})).toBe(false);
    expect(shouldAllowAnonymousIdentity({})).toBe(false);
  });

  test('development identity gates require explicit true string', () => {
    expect(
      shouldAllowSimulatedIdentity({
        TTOWN_ENV: 'development',
        TTOWN_ALLOW_SIMULATED_IDENTITY: 'true',
      }),
    ).toBe(true);
    expect(
      shouldAllowAnonymousIdentity({
        TTOWN_ENV: 'development',
        TTOWN_ALLOW_ANONYMOUS_IDENTITY: 'true',
      }),
    ).toBe(true);
    expect(shouldAllowSimulatedIdentity({ TTOWN_ALLOW_SIMULATED_IDENTITY: 'true' })).toBe(false);
    expect(shouldAllowAnonymousIdentity({ TTOWN_ALLOW_ANONYMOUS_IDENTITY: 'true' })).toBe(false);
    expect(
      shouldAllowSimulatedIdentity({
        TTOWN_ENV: 'prodution',
        TTOWN_ALLOW_SIMULATED_IDENTITY: 'true',
      }),
    ).toBe(false);
    expect(
      shouldAllowAnonymousIdentity({
        TTOWN_ENV: 'prodution',
        TTOWN_ALLOW_ANONYMOUS_IDENTITY: 'true',
      }),
    ).toBe(false);
    expect(
      shouldAllowSimulatedIdentity({
        TTOWN_ENV: 'preview',
        TTOWN_ALLOW_SIMULATED_IDENTITY: 'true',
      }),
    ).toBe(false);
    expect(
      shouldAllowAnonymousIdentity({
        TTOWN_ENV: 'production',
        TTOWN_ALLOW_ANONYMOUS_IDENTITY: 'true',
      }),
    ).toBe(false);
  });
});
