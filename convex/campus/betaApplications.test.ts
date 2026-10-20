import {
  BETA_PRIVACY_CONSENT_VERSION,
  LEGACY_BETA_PRIVACY_CONSENT_VERSION,
  isAcceptedBetaPrivacyVersion,
  assertBetaApplicationReviewTransition,
  defaultBetaSettings,
  validateBetaApplication,
  validateBetaSettings,
} from './betaApplications';
import { assertInviteCapacitySnapshot, isUnactivatedInviteExpired } from './invites';

const validApplication = {
  email: 'ada@mails.tsinghua.edu.cn',
  motivation: 'I want to test NPC dialogue and report specific problems.',
  featureInterests: ['npc_chat'],
  wechatId: 'student_contact',
  participationIntent: 'yes' as const,
  privacyConsentVersion: BETA_PRIVACY_CONSENT_VERSION,
};

describe('closed beta applications', () => {
  // The questionnaire intake is retired: the validator classifies without a
  // supplied registry, so every application fails closed regardless of email.
  test.each([
    'ada@mails.tsinghua.edu.cn',
    'student@stu.pku.edu.cn',
    'alumni@pku.org.cn',
    'person@gmail.com',
  ])('fails closed for %s because no registry is supplied', (email) => {
    expect(() => validateBetaApplication({ ...validApplication, email })).toThrow(
      'Closed-beta applications currently require a supported Tsinghua campus email.',
    );
  });

  test('rejects honeypot submissions before classification', () => {
    expect(() =>
      validateBetaApplication({ ...validApplication, website: 'spam.example' }),
    ).toThrow('Unable to accept this application.');
  });

  test('fails closed even for incomplete or stale questionnaire input', () => {
    expect(() =>
      validateBetaApplication({ ...validApplication, participationIntent: undefined as never }),
    ).toThrow();
    expect(() =>
      validateBetaApplication({ ...validApplication, privacyConsentVersion: 'future-version' }),
    ).toThrow();
    expect(() => validateBetaApplication({ ...validApplication, wechatId: '  ' })).toThrow();
  });

  test('allows known notice versions during rollout and rejects unknown configuration', () => {
    expect(
      isAcceptedBetaPrivacyVersion(
        BETA_PRIVACY_CONSENT_VERSION,
        LEGACY_BETA_PRIVACY_CONSENT_VERSION,
      ),
    ).toBe(true);
    expect(
      isAcceptedBetaPrivacyVersion(
        LEGACY_BETA_PRIVACY_CONSENT_VERSION,
        BETA_PRIVACY_CONSENT_VERSION,
      ),
    ).toBe(false);
    expect(isAcceptedBetaPrivacyVersion(BETA_PRIVACY_CONSENT_VERSION, 'future')).toBe(false);
  });

  test('validates adjustable total, university, and invitation limits', () => {
    expect(validateBetaSettings(defaultBetaSettings)).toEqual(defaultBetaSettings);
    expect(() => validateBetaSettings({ ...defaultBetaSettings, totalCapacity: 21 })).toThrow(
      'Per-school capacity',
    );
    expect(() => validateBetaSettings({ ...defaultBetaSettings, inviteTtlDays: 0 })).toThrow(
      'Invite lifetime',
    );
  });

  test('enforces total and per-school capacity at the last seat', () => {
    expect(() =>
      assertInviteCapacitySnapshot(
        defaultBetaSettings,
        { total: 9, thu: 9, pku: 0 },
        'thu_town',
        1,
      ),
    ).not.toThrow();
    expect(() =>
      assertInviteCapacitySnapshot(
        defaultBetaSettings,
        { total: 10, thu: 10, pku: 0 },
        'thu_town',
        1,
      ),
    ).toThrow('capacity is full');
    expect(() =>
      assertInviteCapacitySnapshot(
        { ...defaultBetaSettings, totalCapacity: 20, pkuCapacity: 10 },
        { total: 10, thu: 10, pku: 0 },
        'thu_town',
        1,
      ),
    ).toThrow('for this university is full');
  });

  test('unlimited invitations ignore seat counts but still reject closed campuses', () => {
    const settings = { ...defaultBetaSettings, invitationLimitEnabled: false };
    const counts = { total: 20_000, thu: 20_000, pku: 0 };
    expect(() => assertInviteCapacitySnapshot(settings, counts, 'thu_town', 100)).not.toThrow();
    expect(() => assertInviteCapacitySnapshot(settings, counts, 'pku_town', 1)).toThrow(
      'not open for beta invitations',
    );
    expect(() => assertInviteCapacitySnapshot(settings, counts, 'unknown', 1)).toThrow();
  });

  test('rejects invitations for a campus that is not open', () => {
    expect(() =>
      assertInviteCapacitySnapshot(
        { ...defaultBetaSettings, totalCapacity: 20, pkuCapacity: 10 },
        { total: 0, thu: 0, pku: 0 },
        'pku_town',
        1,
      ),
    ).toThrow('not open for beta invitations');
  });

  test('expires only unactivated invitations', () => {
    expect(isUnactivatedInviteExpired({ status: 'invited', expiresAt: 999 }, 1_000)).toBe(true);
    expect(isUnactivatedInviteExpired({ status: 'used', expiresAt: 999 }, 1_000)).toBe(false);
    expect(isUnactivatedInviteExpired({ status: 'invited' }, 1_000)).toBe(false);
  });

  test('does not reopen terminal application states through ordinary review', () => {
    expect(assertBetaApplicationReviewTransition('submitted', 'shortlisted')).toBe('shortlisted');
    expect(assertBetaApplicationReviewTransition('not_selected', 'shortlisted')).toBe(
      'shortlisted',
    );
    expect(() => assertBetaApplicationReviewTransition('approved', 'not_selected')).toThrow(
      'managed through its invitation',
    );
    expect(() => assertBetaApplicationReviewTransition('withdrawn', 'shortlisted')).toThrow(
      'cannot be reviewed again',
    );
  });
});
