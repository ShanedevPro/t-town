import { readFileSync } from 'fs';
import { join } from 'path';

const readSource = (path: string) => readFileSync(join(process.cwd(), path), 'utf8');

describe('public backend security boundaries', () => {
  test('keeps arbitrary engine inputs internal and authorizes the public wrapper', () => {
    const mainSource = readSource('convex/aiTown/main.ts');
    const worldSource = readSource('convex/world.ts');

    expect(mainSource).toContain('export const sendInput = internalMutation');
    expect(worldSource).toContain('authorizePublicWorldInput');
    expect(worldSource).toContain("withIndex('byEngineId'");
    expect(worldSource).toContain('ownerTokenIdentifier');
  });

  test('binds public input status to its owner', () => {
    const mainSource = readSource('convex/aiTown/main.ts');
    const schemaSource = readSource('convex/engine/schema.ts');

    expect(schemaSource).toContain('ownerTokenIdentifier: v.optional(v.string())');
    expect(mainSource).toContain('assertInputOwner');
  });

  test('requires a verified campus actor for every live campus-state query', () => {
    const campusSource = readSource('convex/campus.ts');

    expect(campusSource).toContain('const actor = await requireCampusActor(ctx, args)');
    expect(campusSource).toContain('requireCampusReadScope(actor.universityId, args.universityId)');
    expect(campusSource.match(/await requireInvitedCampusActor\(ctx(?:, args)?\)/g)?.length).toBeGreaterThanOrEqual(4);
    expect(campusSource).toContain('export const getCampusRankingInternal = internalQuery');
    expect(campusSource).toContain('Campus reads are limited to your verified school.');
  });

  test('keeps live media, sponsor, and beta settings behind a verified actor', () => {
    const musicSource = readSource('convex/music.ts');
    const sponsorsSource = readSource('convex/sponsors.ts');
    const applicationsSource = readSource('convex/campusBetaApplications.ts');
    const caddySource = readSource('deploy/self-hosted-production/Caddyfile');

    expect(musicSource).toContain('await requireInvitedCampusActor(ctx, args)');
    expect(sponsorsSource).toContain('await requireInvitedCampusActor(ctx, args)');
    expect(applicationsSource).toContain('await requireCampusActor(ctx, args)');
    expect(caddySource).toContain('/api/dashboard*');
    expect(caddySource).toContain('respond @internal_path 404');
  });

  test('reuses an in-flight join instead of queuing duplicate player creation', () => {
    const worldSource = readSource('convex/world.ts');
    const schemaSource = readSource('convex/engine/schema.ts');

    expect(schemaSource).toContain("index('byEngineOwnerName'");
    expect(worldSource).toContain("withIndex('byEngineOwnerName'");
    expect(worldSource).toContain("q.eq(q.field('returnValue'), undefined)");
    expect(worldSource).toContain('return pendingJoin._id');
  });

  test('deduplicates and rate-limits every public lifecycle input', () => {
    const worldSource = readSource('convex/world.ts');
    const engineSource = readSource('convex/engine/abstractGame.ts');

    expect(worldSource).toContain('engineInsertOrReturnPendingLifecycleInput');
    expect(worldSource).toContain("'join',");
    expect(worldSource).toContain("'leave',");
    expect(worldSource).toContain("'touchPresence',");
    expect(worldSource).toContain("code: 'LIFECYCLE_RATE_LIMITED'");
    expect(engineSource).toContain("type PublicLifecycleInputName = 'join' | 'leave' | 'touchPresence'");
    expect(engineSource).toContain(".eq('name', name)");
    expect(engineSource).toContain("q.eq(q.field('returnValue'), undefined)");
    expect(engineSource).toContain('LIFECYCLE_WRITE_WINDOW_LIMIT = 10');
    expect(engineSource).toContain('LIFECYCLE_WRITE_DAILY_LIMIT = 2_000');
    expect(engineSource).toContain("LIFECYCLE_QUOTA_ROW_KEY = '__lifecycle__'");
  });

  test('replaces an in-flight movement instead of growing the durable input queue', () => {
    const worldSource = readSource('convex/world.ts');
    const engineSource = readSource('convex/engine/abstractGame.ts');

    expect(worldSource).toContain("args.name === 'moveTo'");
    expect(worldSource).toContain('engineInsertOrReplacePendingMovement');
    expect(engineSource).toContain(".eq('name', 'moveTo')");
    expect(engineSource).toContain("q.eq(q.field('returnValue'), undefined)");
    expect(engineSource).toContain('args: movementArgsWithRestartPending(args)');
    expect(worldSource).toContain("movement.status === 'rateLimited'");
    expect(worldSource).toContain("code: 'MOVEMENT_RATE_LIMITED'");
    expect(worldSource).toContain("movement.status === 'replaced'");
    expect(worldSource).toContain('await kickEngine(ctx, worldStatus.worldId)');
    expect(engineSource).toContain('movementRestartPending(pending.args)');
    expect(engineSource).toContain("status: 'rateLimited'");
  });

  test('does not write generated memory content to server logs', () => {
    const memorySource = readSource('convex/agent/memory.ts');

    expect(memorySource).not.toContain("console.debug('reflection', reflection)");
    expect(memorySource).not.toContain(
      "console.debug('adding reflection memory...', item.insight)",
    );
    expect(memorySource).toContain("console.debug('memory_importance_parse_failed')");
  });

  test('keeps legacy shared student message writes disabled', () => {
    const messagesSource = readSource('convex/messages.ts');

    expect(messagesSource).toContain('resolvePublicWorldActor');
    expect(messagesSource).toContain('authorizeConversationMembership');
    expect(messagesSource).toContain('Legacy shared conversations are internal-only');
  });

  test('fails closed and campus-scopes Preview administrator world controls', () => {
    const testingSource = readSource('convex/testing.ts');

    expect(testingSource).toContain('requireAdminActor');
    expect(testingSource).toContain("process.env.TTOWN_ENV === 'development'");
    expect(testingSource).toContain("process.env.TTOWN_ENV === 'preview'");
    expect(testingSource).toContain("code: 'TESTING_CONTROLS_DISABLED'");
    expect(testingSource).toContain('export const stop = mutation');
    expect(testingSource).toContain('export const resume = mutation');
    expect(testingSource).toContain('export const restoreWorldStatus = mutation');
    expect(testingSource).toContain('export const stopInternal = internalMutation');
    expect(testingSource).toContain('export const resumeInternal = internalMutation');
    expect(testingSource).toContain('export const restoreWorldStatusInternal = internalMutation');
    expect(
      testingSource.match(/requireAdminUniversityScope\(admin, args\.universityId\)/g),
    ).toHaveLength(3);
    expect(testingSource).toContain('await stopWorld(ctx, universityId)');
    expect(testingSource).toContain('await resumeWorld(ctx, universityId)');
    expect(testingSource).toContain('await restoreWorld(ctx, universityId, args.status)');
    expect(testingSource).not.toContain(
      'async function stopWorld(ctx: Parameters<typeof stopEngine>[0], universityId?: string) {\n  if (process.env.STOP_NOT_ALLOWED)',
    );
  });

  test('keeps council QA reads internal when simulated identity is disabled', () => {
    const testingSource = readSource('convex/testing.ts');

    expect(testingSource).toContain('internal.campus.getLatestDailyCouncilInternal');
    expect(testingSource).toContain('internal.campus.listCampusNewsInternal');
    expect(testingSource).not.toContain('api.campus.getLatestDailyCouncil');
    expect(testingSource).not.toContain('api.campus.listCampusNews');
  });

  test('does not expose an unauthenticated external-media webhook', () => {
    const httpSource = readSource('convex/http.ts');
    const clerkWebhookSource = readSource('convex/clerkWebhook.ts');
    const aliyunActionSource = readSource('convex/aliyunEmailAction.ts');
    const musicSource = readSource('convex/music.ts');

    expect(httpSource).not.toContain('replicate_webhook');
    expect(httpSource).toContain("path: '/clerk-webhook'");
    expect(clerkWebhookSource).toContain('verifyClerkWebhookEvent(');
    expect(clerkWebhookSource).toContain("'svix-signature': requiredHeader(request");
    expect(clerkWebhookSource).toContain('new Webhook(signingSecret).verify');
    expect(clerkWebhookSource).toContain("event.type !== 'user.deleted'");
    expect(clerkWebhookSource).toContain('confirmClerkUserDeletedRef');
    expect(clerkWebhookSource).toContain('ctx.runAction(sendAliyunEmailRef');
    expect(clerkWebhookSource).not.toContain("from 'node:crypto'");
    expect(clerkWebhookSource).not.toContain("from './aliyunDirectMail'");
    expect(aliyunActionSource).toContain("'use node'");
    expect(aliyunActionSource).toContain('export const send = internalAction');
    expect(aliyunActionSource).toContain('sendAliyunDirectMail');
    expect(aliyunActionSource).toContain('sanitizeProviderError(error)');
    expect(aliyunActionSource).not.toContain('console.');
    expect(musicSource).not.toContain('handleReplicateWebhook');
    expect(musicSource).not.toContain("from 'replicate'");
    expect(musicSource).toContain('return null;');
  });

  test('bounds public HTTP action bodies at the production gateway', () => {
    const caddySource = readSource('deploy/self-hosted-production/Caddyfile');

    expect(caddySource).toContain('@clerk_webhook path /clerk-webhook');
    expect(caddySource).toContain('max_size 64KB');
    expect(caddySource).toContain('@beta_applications path /api/beta/applications');
    expect(caddySource).toContain('max_size 16KB');
  });

  test('constrains browser API responses at the production gateway', () => {
    const caddySource = readSource('deploy/self-hosted-production/Caddyfile');

    expect(caddySource).toContain(
      "Content-Security-Policy \"default-src 'none'; base-uri 'none'; frame-ancestors 'none'\"",
    );
    expect(caddySource).toContain(
      'Strict-Transport-Security "max-age=31536000; includeSubDomains"',
    );
    expect(caddySource).toContain('X-Content-Type-Options nosniff');
    expect(caddySource).not.toContain('header_down -Access-Control-Allow-Origin');
    expect(
      caddySource.match(
        /header_down Access-Control-Allow-Origin "https:\/\/town\.example\.invalid"/g,
      ),
    ).toHaveLength(3);
  });
});
