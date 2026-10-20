import {
  WAITLIST_PRIVACY_VERSION,
  WAITLIST_SUBMISSION_RATE_LIMIT,
  canSubmitWaitlist,
  findWaitlistSchoolByName,
  hasWaitlistEmailShape,
  isTsinghuaEmail,
  isWaitlistCanaryEmail,
  isWaitlistIntakeOpen,
  nextWaitlistRateWindow,
  recognizeWaitlistSchool,
  sanitizeWaitlistRecordForOwner,
  validateWaitlistSubmission,
  type WaitlistRecord,
} from './waitlist';
import { reviewedRegistryFixture } from '../../shared/schoolRegistry.fixture';

const thuSchool = { id: 'thu_town', nameZh: '清华大学', nameEn: 'Tsinghua University' };
const pkuSchool = { id: 'pku_town', nameZh: '北京大学', nameEn: 'Peking University' };

const baseSubmission = {
  schoolName: '未知学院',
  featureInterests: ['npc_chat'],
  privacyConsentVersion: WAITLIST_PRIVACY_VERSION,
};

const record = (overrides: Partial<WaitlistRecord> = {}) =>
  ({
    _id: 'requests:1' as WaitlistRecord['_id'],
    tokenIdentifier: 'https://identity.test|userPku',
    verifiedEmail: 'ada@stu.pku.edu.cn',
    verifiedEmailDomain: 'stu.pku.edu.cn',
    homeUniversityId: 'pku_town',
    status: 'waitlisted',
    createdAt: 10,
    updatedAt: 20,
    ...overrides,
  }) as WaitlistRecord;

describe('recognizeWaitlistSchool', () => {
  test.each([
    ['ada@mails.tsinghua.edu.cn', thuSchool],
    ['prof@mail.tsinghua.edu.cn', thuSchool],
    ['alumni@tsinghua.org.cn', thuSchool],
    ['ada@stu.pku.edu.cn', pkuSchool],
    ['prof@pku.edu.cn', pkuSchool],
    ['alumni@alumni.pku.edu.cn', pkuSchool],
  ])('recognizes the exact approved domain %s', (email, school) => {
    expect(recognizeWaitlistSchool(email, reviewedRegistryFixture)).toEqual(school);
  });

  test('normalizes case and surrounding whitespace', () => {
    expect(recognizeWaitlistSchool('  Ada@Stu.PKU.edu.cn ', reviewedRegistryFixture)).toEqual(
      pkuSchool,
    );
  });

  test('fails closed without a supplied registry', () => {
    expect(recognizeWaitlistSchool('ada@stu.pku.edu.cn')).toBeNull();
  });

  test.each([
    'alumni@pku.org.cn',
    'ada@example.com',
    'ada@other.edu.cn',
    'ada@tsinghua.edu.cn',
    'ada@mails.tsinghua.edu.cn.evil.com',
    'ada@evil-stu.pku.edu.cn',
    'ada@',
    '@stu.pku.edu.cn',
    'ada',
    '',
  ])('never infers a school from %s', (email) => {
    expect(recognizeWaitlistSchool(email, reviewedRegistryFixture)).toBeNull();
  });
});

describe('isTsinghuaEmail (legacy alias for the approved-school check)', () => {
  test.each([
    'ada@mails.tsinghua.edu.cn',
    'prof@mail.tsinghua.edu.cn',
    'alumni@tsinghua.org.cn',
    'ada@stu.pku.edu.cn',
    'ada@pku.edu.cn',
  ])('accepts the approved identity %s', (email) => {
    expect(isTsinghuaEmail(email, reviewedRegistryFixture)).toBe(true);
  });

  test.each(['alumni@pku.org.cn', 'ada@example.com', 'ada@other.edu.cn', 'ada@tsinghua.edu.cn'])(
    'rejects the unapproved or pending domain %s',
    (email) => {
      expect(isTsinghuaEmail(email, reviewedRegistryFixture)).toBe(false);
    },
  );

  test('fails closed without a supplied registry', () => {
    expect(isTsinghuaEmail('ada@mails.tsinghua.edu.cn')).toBe(false);
  });
});

describe('hasWaitlistEmailShape', () => {
  test('accepts one valid single address', () => {
    expect(hasWaitlistEmailShape(' Ada@Example.com ')).toBe(true);
  });

  test.each(['ada', 'ada@', '@example.com', 'a@b@c.com', ''])('rejects %s', (email) => {
    expect(hasWaitlistEmailShape(email)).toBe(false);
  });
});

describe('waitlist intake canary', () => {
  test('opens for the exact configured address only', () => {
    const env = { TTOWN_WAITLIST_CANARY_EMAIL: 'Canary@Example.com' };
    expect(isWaitlistCanaryEmail('canary@example.com', env)).toBe(true);
    expect(isWaitlistCanaryEmail(' canary@example.com ', env)).toBe(true);
    expect(isWaitlistCanaryEmail('other@example.com', env)).toBe(false);
    expect(isWaitlistCanaryEmail('canary@example.com.evil.com', env)).toBe(false);
    expect(isWaitlistCanaryEmail('canary', env)).toBe(false);
    expect(isWaitlistCanaryEmail('', env)).toBe(false);
  });

  test('is inert when unset or blank', () => {
    expect(isWaitlistCanaryEmail('canary@example.com', {})).toBe(false);
    expect(
      isWaitlistCanaryEmail('canary@example.com', { TTOWN_WAITLIST_CANARY_EMAIL: '   ' }),
    ).toBe(false);
  });

  test('intake opens on the stored flag or the canary, never on a school email', () => {
    const canaryEnv = { TTOWN_WAITLIST_CANARY_EMAIL: 'canary@example.com' };
    expect(isWaitlistIntakeOpen({ waitlistOpen: true }, 'anyone@example.com', {})).toBe(true);
    expect(isWaitlistIntakeOpen({}, 'anyone@example.com', canaryEnv)).toBe(false);
    expect(isWaitlistIntakeOpen({}, 'canary@example.com', canaryEnv)).toBe(true);
    expect(isWaitlistIntakeOpen({ waitlistOpen: false }, 'canary@example.com', canaryEnv)).toBe(
      true,
    );
    expect(isWaitlistIntakeOpen({}, 'ada@stu.pku.edu.cn', canaryEnv)).toBe(false);
  });
});

describe('findWaitlistSchoolByName', () => {
  test('matches registry names only', () => {
    expect(findWaitlistSchoolByName('北京大学', reviewedRegistryFixture)).toEqual(pkuSchool);
    expect(findWaitlistSchoolByName(' tsinghua university ', reviewedRegistryFixture)).toEqual(
      thuSchool,
    );
    expect(findWaitlistSchoolByName('未知学院', reviewedRegistryFixture)).toBeNull();
    expect(findWaitlistSchoolByName(undefined, reviewedRegistryFixture)).toBeNull();
    expect(findWaitlistSchoolByName('北京大学')).toBeNull();
  });
});

describe('validateWaitlistSubmission', () => {
  test('derives a recognized school from the verified email and ignores the claim', () => {
    expect(
      validateWaitlistSubmission(
        { ...baseSubmission, schoolName: 'Fake University' },
        'ada@stu.pku.edu.cn',
        reviewedRegistryFixture,
      ),
    ).toMatchObject({
      homeUniversityId: 'pku_town',
      schoolName: '北京大学',
      schoolVerification: 'recognized',
      featureInterests: ['npc_chat'],
      privacyConsentVersion: WAITLIST_PRIVACY_VERSION,
    });
  });

  test('keeps an unknown, pending, or personal email under its own school name', () => {
    for (const email of ['ada@example.com', 'ada@other-institute.edu.cn', 'alumni@pku.org.cn']) {
      expect(
        validateWaitlistSubmission(baseSubmission, email, reviewedRegistryFixture),
      ).toMatchObject({
        homeUniversityId: 'unknown',
        schoolName: '未知学院',
        schoolVerification: 'pending',
      });
    }
  });

  test.each(['', '   ', 'x'.repeat(101)])('rejects an unusable school name %s', (schoolName) => {
    expect(() =>
      validateWaitlistSubmission(
        { ...baseSubmission, schoolName },
        'ada@example.com',
        reviewedRegistryFixture,
      ),
    ).toThrow('School name');
  });

  test('accepts a 100 character school name', () => {
    expect(
      validateWaitlistSubmission(
        { ...baseSubmission, schoolName: '名'.repeat(100) },
        'ada@example.com',
        reviewedRegistryFixture,
      ).schoolName,
    ).toHaveLength(100);
  });

  test('requires at least one known feature interest', () => {
    expect(() =>
      validateWaitlistSubmission(
        { ...baseSubmission, featureInterests: [] },
        'ada@example.com',
        reviewedRegistryFixture,
      ),
    ).toThrow('at least one valid feature');
    expect(() =>
      validateWaitlistSubmission(
        { ...baseSubmission, featureInterests: ['free_access'] },
        'ada@example.com',
        reviewedRegistryFixture,
      ),
    ).toThrow('at least one valid feature');
  });

  test('deduplicates interests and keeps only the selected Other explanation', () => {
    const validated = validateWaitlistSubmission(
      {
        ...baseSubmission,
        featureInterests: ['npc_chat', 'npc_chat', 'other'],
        featureInterestOther: '  Map editor  ',
      },
      'ada@example.com',
      reviewedRegistryFixture,
    );
    expect(validated.featureInterests).toEqual(['npc_chat', 'other']);
    expect(validated.featureInterestOther).toBe('Map editor');
    expect(
      validateWaitlistSubmission(
        { ...baseSubmission, featureInterests: ['npc_chat'], featureInterestOther: 'ignored' },
        'ada@example.com',
        reviewedRegistryFixture,
      ),
    ).not.toHaveProperty('featureInterestOther');
  });

  test('requires the Other explanation and caps it at 100 characters', () => {
    expect(() =>
      validateWaitlistSubmission(
        { ...baseSubmission, featureInterests: ['other'] },
        'ada@example.com',
        reviewedRegistryFixture,
      ),
    ).toThrow('Describe the feature');
    expect(() =>
      validateWaitlistSubmission(
        { ...baseSubmission, featureInterests: ['other'], featureInterestOther: 'x'.repeat(101) },
        'ada@example.com',
        reviewedRegistryFixture,
      ),
    ).toThrow('Other feature');
  });

  test('keeps motivation optional but bounded at 300 characters', () => {
    expect(
      validateWaitlistSubmission(
        { ...baseSubmission, motivation: '  hi  ' },
        'ada@example.com',
        reviewedRegistryFixture,
      ).motivation,
    ).toBe('hi');
    expect(
      validateWaitlistSubmission(baseSubmission, 'ada@example.com', reviewedRegistryFixture),
    ).not.toHaveProperty('motivation');
    expect(() =>
      validateWaitlistSubmission(
        { ...baseSubmission, motivation: 'x'.repeat(301) },
        'ada@example.com',
        reviewedRegistryFixture,
      ),
    ).toThrow('Motivation');
    expect(
      validateWaitlistSubmission(
        { ...baseSubmission, motivation: 'x'.repeat(300) },
        'ada@example.com',
        reviewedRegistryFixture,
      ).motivation,
    ).toHaveLength(300);
  });

  test('reuses the existing WeChat and discovery semantics', () => {
    expect(
      validateWaitlistSubmission(
        { ...baseSubmission, wechatId: '  wx_1  ' },
        'ada@example.com',
        reviewedRegistryFixture,
      ).wechatId,
    ).toBe('wx_1');
    expect(() =>
      validateWaitlistSubmission(
        { ...baseSubmission, wechatId: 'x'.repeat(81) },
        'ada@example.com',
        reviewedRegistryFixture,
      ),
    ).toThrow('WeChat ID');
    expect(() =>
      validateWaitlistSubmission(
        { ...baseSubmission, wechatId: 'a\nb' },
        'ada@example.com',
        reviewedRegistryFixture,
      ),
    ).toThrow('single line');
    expect(() =>
      validateWaitlistSubmission(
        { ...baseSubmission, discoverySource: 'telegram' },
        'ada@example.com',
        reviewedRegistryFixture,
      ),
    ).toThrow('discovery source');
    const validated = validateWaitlistSubmission(
      {
        ...baseSubmission,
        discoverySource: 'other',
        discoverySourceOther: '  Campus poster  ',
      },
      'ada@example.com',
      reviewedRegistryFixture,
    );
    expect(validated).toMatchObject({
      discoverySource: 'other',
      discoverySourceOther: 'Campus poster',
    });
    expect(
      validateWaitlistSubmission(
        { ...baseSubmission, discoverySource: 'friend', discoverySourceOther: 'dropped' },
        'ada@example.com',
        reviewedRegistryFixture,
      ),
    ).not.toHaveProperty('discoverySourceOther');
  });

  test.each(['beta-2026-09-16', 'waitlist-2026-09-20', ''])(
    'rejects the stale privacy notice %s',
    (privacyConsentVersion) => {
      expect(() =>
        validateWaitlistSubmission(
          { ...baseSubmission, privacyConsentVersion },
          'ada@example.com',
          reviewedRegistryFixture,
        ),
      ).toThrow('privacy notice');
    },
  );
});

describe('canSubmitWaitlist', () => {
  test('never lets a supported campus email join the waitlist', () => {
    expect(canSubmitWaitlist({ intakeOpen: true, supportedCampusEmail: true, record: null })).toBe(
      false,
    );
    expect(
      canSubmitWaitlist({
        intakeOpen: true,
        supportedCampusEmail: true,
        record: record({ status: 'waitlisted' }),
      }),
    ).toBe(false);
  });

  test('requires open intake for a new or withdrawn record', () => {
    expect(
      canSubmitWaitlist({ intakeOpen: false, supportedCampusEmail: false, record: null }),
    ).toBe(false);
    expect(canSubmitWaitlist({ intakeOpen: true, supportedCampusEmail: false, record: null })).toBe(
      true,
    );
    expect(
      canSubmitWaitlist({
        intakeOpen: false,
        supportedCampusEmail: false,
        record: record({ status: 'withdrawn' }),
      }),
    ).toBe(false);
    expect(
      canSubmitWaitlist({
        intakeOpen: true,
        supportedCampusEmail: false,
        record: record({ status: 'withdrawn' }),
      }),
    ).toBe(true);
  });

  test.each(['requested', 'waitlisted', 'completed'] as const)(
    'keeps an existing %s record editable while intake is closed',
    (status) => {
      expect(
        canSubmitWaitlist({
          intakeOpen: false,
          supportedCampusEmail: false,
          record: record({ status }),
        }),
      ).toBe(true);
    },
  );
});

describe('sanitizeWaitlistRecordForOwner', () => {
  test('hides review internals and the account token', () => {
    const sanitized = sanitizeWaitlistRecordForOwner(
      record({
        internalNote: 'admin only',
        reviewedBy: 'https://identity.test|userAdmin',
        reviewedAt: 30,
        wechatId: 'wx_1',
        schoolVerification: 'verified',
      }),
    );
    expect(sanitized).toMatchObject({
      status: 'waitlisted',
      schoolVerification: 'verified',
      homeUniversityId: 'pku_town',
      wechatId: 'wx_1',
      createdAt: 10,
      updatedAt: 20,
    });
    expect(JSON.stringify(sanitized)).not.toContain('admin only');
    expect(sanitized).not.toHaveProperty('internalNote');
    expect(sanitized).not.toHaveProperty('reviewedBy');
    expect(sanitized).not.toHaveProperty('reviewedAt');
    expect(sanitized).not.toHaveProperty('tokenIdentifier');
    expect(sanitized).not.toHaveProperty('rateWindowCount');
  });
});

describe('nextWaitlistRateWindow', () => {
  test('starts, fills and resets the persisted window', () => {
    const now = 1_000_000;
    expect(nextWaitlistRateWindow(null, now)).toEqual({
      rateWindowStartedAt: now,
      rateWindowCount: 1,
    });
    const windowMs = 15 * 60 * 1000;
    const first = nextWaitlistRateWindow(null, now);
    const second = nextWaitlistRateWindow(first, now + 1);
    expect(second).toEqual({ rateWindowStartedAt: now, rateWindowCount: 2 });
    expect(nextWaitlistRateWindow(first, now + windowMs + 1)).toEqual({
      rateWindowStartedAt: now + windowMs + 1,
      rateWindowCount: 1,
    });
  });

  test('blocks the submit after the limit but keeps the window start', () => {
    const now = 1_000_000;
    const exhausted = {
      rateWindowStartedAt: now,
      rateWindowCount: WAITLIST_SUBMISSION_RATE_LIMIT,
    };
    expect(() => nextWaitlistRateWindow(exhausted, now + 1)).toThrow('Too many waitlist updates');
    // A legacy row with an open window but no stored count counts as one use.
    expect(
      nextWaitlistRateWindow({ rateWindowStartedAt: now, rateWindowCount: undefined }, now + 1),
    ).toEqual({ rateWindowStartedAt: now, rateWindowCount: 1 });
  });
});
