import { readFileSync } from 'node:fs';

const source = readFileSync(new URL('./campusBetaApplications.ts', import.meta.url), 'utf8');
const schema = readFileSync(new URL('./campus/schema.ts', import.meta.url), 'utf8');
const crons = readFileSync(new URL('./crons.ts', import.meta.url), 'utf8');
const accountDeletion = readFileSync(
  new URL('./campusAccountDeletion.ts', import.meta.url),
  'utf8',
);

describe('beta application lifecycle wiring', () => {
  test('keeps public submission internal and protects every review operation', () => {
    expect(source).toContain('export const submitApplicationInternal = internalMutation');
    expect(source).not.toContain('export const submitApplication = mutation');
    expect(source).toContain('export const submitAuthenticatedApplication = mutation');
    expect(source).toContain('export const getMyApplicationStatus = query');
    expect(source).toContain('const actor = await requireCampusActor(ctx, args)');
    expect(source.match(/requireAdminActor\(ctx, args\)/g)?.length).toBeGreaterThanOrEqual(8);
  });

  test('supports combined status, school, cohort, and bounded time filtering', () => {
    expect(source).toContain('submittedAfter: v.optional(v.number())');
    expect(source).toContain('submittedBefore: v.optional(v.number())');
    expect(source).toContain('filterApplicationTimeRange');
    expect(source).toContain("q.field('createdAt')");
    expect(source).toContain(
      'const universityId = requireAdminUniversityScope(admin, args.universityId)',
    );
  });

  test('binds application and invitation management to the administrator campus', () => {
    expect(
      source.match(/requireApplicationForAdmin\(ctx, args\.applicationId, admin\)/g)?.length,
    ).toBeGreaterThanOrEqual(3);
    expect(
      source.match(/requireInviteForAdmin\(ctx, args\.email, admin\)/g)?.length,
    ).toBeGreaterThanOrEqual(3);
    expect(source).toContain('application.universityId !== admin.universityId');
    expect(source).toContain('invite.universityId !== admin.universityId');
  });

  test('defines indexed application, settings, and hashed rate-limit records', () => {
    expect(schema).toContain('campusBetaApplications: defineTable');
    expect(schema).toContain('campusBetaSettings: defineTable');
    expect(schema).toContain('campusBetaApplicationRateLimits: defineTable');
    expect(schema).toContain(".index('byCohortUniversityStatus'");
    expect(schema).toContain(".index('byKeyHash', ['keyHash'])");
    expect(schema).toContain(".index('byApplicantTokenIdentifier', ['applicantTokenIdentifier'])");
  });

  test('keeps public applications append-only and separates them from verified submissions', () => {
    const submitSource = source.slice(
      source.indexOf('async function submitApplication'),
      source.indexOf('async function findLatestApplicationForActor'),
    );
    const deleteInviteSource = accountDeletion.slice(
      accountDeletion.indexOf('async function deleteInviteAndApplications'),
      accountDeletion.indexOf('async function deleteIdentityBoundApplication'),
    );

    expect(submitSource).not.toContain("query('campusBetaApplications')");
    expect(submitSource).not.toContain('if (existing) return');
    expect(submitSource).toContain("ctx.db.insert('campusBetaApplications'");
    const deleteApplicationsSource = deleteInviteSource.slice(
      deleteInviteSource.indexOf("query('campusBetaApplications')"),
    );
    expect(deleteApplicationsSource).toContain('.first()');
    expect(deleteApplicationsSource).not.toContain('.unique()');
    expect(source).toContain('identityVerified: Boolean(applicantTokenIdentifier)');
    expect(source).toContain('await ctx.db.delete(application._id)');
    expect(source).not.toContain('deleteApplicationRowsByEmail');
  });

  test('binds visitor applications to the verified actor and returns an existing receipt', () => {
    const authenticatedSource = source.slice(
      source.indexOf('export const submitAuthenticatedApplication'),
      source.indexOf('export const submitApplicationInternal'),
    );
    expect(authenticatedSource).toContain('actor.verifiedEmail');
    expect(authenticatedSource).toContain('actor.tokenIdentifier');
    expect(authenticatedSource).toContain('findLatestApplicationForActor');
    expect(authenticatedSource).toContain('alreadySubmitted: true');
    expect(authenticatedSource).not.toContain('email: v.string()');
  });

  test('issues invitations only from verified account-bound applications', () => {
    const inviteSource = source.slice(
      source.indexOf('export const issueInvite'),
      source.indexOf('export const markInviteSent'),
    );
    expect(inviteSource).toContain('if (!application.applicantTokenIdentifier)');
    expect(inviteSource).toContain(
      'Only an application submitted by a verified campus account can be invited.',
    );
    expect(inviteSource).toContain('tokenIdentifier: application.applicantTokenIdentifier');
    expect(inviteSource).toContain(
      'existingInvite.tokenIdentifier !== application.applicantTokenIdentifier',
    );
  });

  test('does not expose stable application ownership tokens to the admin client', () => {
    const sanitizeSource = source.slice(source.indexOf('function sanitizeApplicationPage'));
    expect(sanitizeSource).toContain('identityVerified: Boolean(applicantTokenIdentifier)');
    expect(sanitizeSource).toContain('...application');
    const reviewSource = source.slice(
      source.indexOf('export const reviewApplication'),
      source.indexOf('export const issueInvite'),
    );
    expect(reviewSource).toContain('return sanitizeApplication(');
  });

  test('issues capacity-checked invitations and expires them on a bounded cron', () => {
    expect(source).toContain('assertInviteCapacity(ctx.db, application.universityId, 1, now)');
    expect(source).toContain("status: 'expired'");
    expect(crons).toContain('expire beta invitations and rate limits');
    expect(crons).toContain('expireInvitesAndRateLimits');
    expect(source).toContain(
      "invite.status === 'expired' || isUnactivatedInviteExpired(invite, now)",
    );
  });

  test('enforces terminal review states and detaches deleted questionnaire data', () => {
    expect(source).toContain(
      'assertBetaApplicationReviewTransition(application.status, args.status)',
    );
    expect(source).toContain('if (invite?.applicationId)');
    expect(source).toContain('applicationId: undefined');
  });
});
