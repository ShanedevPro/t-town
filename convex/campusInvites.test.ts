import { readFileSync } from 'node:fs';
import { normalizeInviteEmail, readCampusInviteAccess } from './campus/invites';

const source = readFileSync(new URL('./campusInvites.ts', import.meta.url), 'utf8');
const invitesSource = readFileSync(new URL('./campus/invites.ts', import.meta.url), 'utf8');
const identitySource = readFileSync(new URL('./campus/identity.ts', import.meta.url), 'utf8');
const entrySource = readFileSync(new URL('./campusEntry.ts', import.meta.url), 'utf8');
const schemaSource = readFileSync(new URL('./campus/schema.ts', import.meta.url), 'utf8');

const openSettings = { applicationRequired: false };

describe('closed beta invitations', () => {
  test('normalizes invitation emails', () => {
    expect(normalizeInviteEmail('  Ada@Mails.Tsinghua.edu.cn ')).toBe('ada@mails.tsinghua.edu.cn');
  });

  test('defines indexed invite records and admin import/list/revoke operations', () => {
    expect(schemaSource).toContain('campusBetaInvites: defineTable');
    expect(schemaSource).toContain(".index('byEmail', ['email'])");
    expect(schemaSource).toContain(".index('byUniversityStatus', ['universityId', 'status'])");
    expect(source).toContain('export const importInvites = mutation');
    expect(source).toContain('export const revokeInvite = mutation');
    expect(source).toContain('export const listInvites = query');
    expect(source).toContain('export const checkRegistrationEligibility = query');
    expect(source).toContain('paginationOpts: paginationOptsValidator');
    expect(source).toContain('assertInviteCapacity');
    expect(source).toContain('applicationId: undefined');
    expect(source).toContain('classification.campusId !== admin.universityId');
    expect(source).toContain('!invite || invite.universityId !== admin.universityId');
    expect(source).toContain(
      'const universityId = requireAdminUniversityScope(admin, args.universityId)',
    );
    expect(source).not.toContain(".withIndex('byStatus', (q) => q.eq('status', args.status!))");
  });

  test('enforces registry admission and revocation in protected entry and campus APIs', () => {
    expect(entrySource).toContain('accountAccess');
    expect(entrySource).toContain('admitAccount');
    expect(entrySource).toContain('Account access has been revoked.');
    expect(identitySource).toContain('export async function requireInvitedCampusActor');
    expect(identitySource).toContain('accountAccess(');
    expect(identitySource).toContain('isProtectedDeploymentEnv');
    expect(identitySource).toContain('Complete beta access and your character profile before entering T-Town.');
    expect(identitySource).toContain('Complete registration before entering T-Town.');
  });

  test('shares one open-registration admission rule across read and consume', () => {
    expect(invitesSource).toContain("OPEN_REGISTRATION_INVITED_BY = 'system:open-registration'");
    expect(invitesSource).toContain('!settings.applicationRequired');
    expect(invitesSource).toContain('isUniversityOpenForEntry(universityId)');
    expect(invitesSource).toContain('invitedBy: OPEN_REGISTRATION_INVITED_BY');
    expect(schemaSource).toContain('applicationRequired: v.optional(v.boolean())');
  });

  test.each([
    [null, { allowed: false, status: 'not_invited' }],
    [
      { universityId: 'thu_town', status: 'revoked' },
      { allowed: false, status: 'revoked' },
    ],
    [
      { universityId: 'thu_town', status: 'invited' },
      { allowed: true, status: 'invited' },
    ],
    [
      { universityId: 'thu_town', status: 'invited', tokenIdentifier: 'token:student' },
      { allowed: true, status: 'invited' },
    ],
    [
      { universityId: 'thu_town', status: 'invited', tokenIdentifier: 'token:other' },
      { allowed: false, status: 'not_invited' },
    ],
    [
      { universityId: 'thu_town', status: 'used', tokenIdentifier: 'token:student' },
      { allowed: true, status: 'used' },
    ],
    [
      { universityId: 'thu_town', status: 'used', tokenIdentifier: 'token:other' },
      { allowed: false, status: 'not_invited' },
    ],
    [
      { universityId: 'thu_town', status: 'expired' },
      { allowed: false, status: 'expired' },
    ],
    [
      { universityId: 'thu_town', status: 'invited', expiresAt: 1 },
      { allowed: false, status: 'expired' },
    ],
  ])('derives protected invite access from the current invite row %#', async (invite, expected) => {
    await expect(
      readCampusInviteAccess(
        fakeDb(invite, null) as never,
        'Student@Mails.Tsinghua.edu.cn',
        'thu_town',
        'token:student',
      ),
    ).resolves.toEqual(expected);
  });

  test.each([
    // Without an invite row, open registration admits the verified identity.
    [null, 'thu_town', { allowed: true, status: 'not_required' }],
    // Expired invitations may self-enroll while the identity matches.
    [
      { universityId: 'thu_town', status: 'expired' },
      'thu_town',
      { allowed: true, status: 'not_required' },
    ],
    [
      { universityId: 'thu_town', status: 'invited', expiresAt: 1 },
      'thu_town',
      { allowed: true, status: 'not_required' },
    ],
    [
      { universityId: 'thu_town', status: 'expired', tokenIdentifier: 'token:student' },
      'thu_town',
      { allowed: true, status: 'not_required' },
    ],
    // Revocations, token bindings and campus mismatches are never bypassed.
    [
      { universityId: 'thu_town', status: 'expired', tokenIdentifier: 'token:other' },
      'thu_town',
      { allowed: false, status: 'expired' },
    ],
    [
      { universityId: 'thu_town', status: 'revoked' },
      'thu_town',
      { allowed: false, status: 'revoked' },
    ],
    [
      { universityId: 'thu_town', status: 'used', tokenIdentifier: 'token:other' },
      'thu_town',
      { allowed: false, status: 'not_invited' },
    ],
    [
      { universityId: 'thu_town', status: 'invited', tokenIdentifier: 'token:other' },
      'thu_town',
      { allowed: false, status: 'not_invited' },
    ],
    [
      { universityId: 'pku_town', status: 'invited' },
      'thu_town',
      { allowed: false, status: 'not_invited' },
    ],
    // A campus that is not open for entry never self-enrolls.
    [null, 'pku_town', { allowed: false, status: 'not_invited' }],
    // Ordinary invites keep reporting their real status in open mode.
    [
      { universityId: 'thu_town', status: 'invited' },
      'thu_town',
      { allowed: true, status: 'invited' },
    ],
  ])(
    'derives open-registration invite access from the current invite row %#',
    async (invite, universityId, expected) => {
      await expect(
        readCampusInviteAccess(
          fakeDb(invite, openSettings) as never,
          'Student@Mails.Tsinghua.edu.cn',
          universityId,
          'token:student',
        ),
      ).resolves.toEqual(expected);
    },
  );
});

type EqBuilder = { eq: (field: string, value: unknown) => EqBuilder };

function fakeDb(invite: unknown, settings: unknown) {
  const q = {} as EqBuilder;
  q.eq = () => q;
  const rows: Record<string, unknown> = {
    campusBetaInvites: invite,
    campusBetaSettings: settings,
  };
  return {
    query: (table: string) => ({
      withIndex: (_name: string, select: (builder: typeof q) => unknown) => {
        select(q);
        return { unique: async () => rows[table] ?? null };
      },
    }),
  };
}
