import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';

const root = fileURLToPath(new URL('../../', import.meta.url));
const read = (path: string) => readFileSync(`${root}${path}`, 'utf8');

describe('T-Town MVP backend contracts', () => {
  test('campus product mutations do not use DEFAULT_NAME as write identity', () => {
    const campusSource = read('convex/campus.ts');

    expect(campusSource).not.toContain('tokenIdentifier: DEFAULT_NAME');
    expect(campusSource).not.toContain("q.eq('tokenIdentifier', DEFAULT_NAME)");
  });

  test('private NPC chats store university id and use authenticated campus actor', () => {
    const chatSource = read('convex/campusNpcChats.ts');
    const schemaSource = read('convex/campus/schema.ts');

    expect(schemaSource).toContain('universityId: v.string()');
    expect(chatSource).toContain('requireInvitedCampusActor');
    expect(chatSource).not.toContain('return `anonymous:${anonymousClientId}`;');
  });

  test('council is cron or admin owned, not public user owned', () => {
    const councilSource = read('convex/campusCouncil.ts');
    const cronSource = read('convex/crons.ts');

    expect(councilSource).toContain('internalAction');
    expect(cronSource).not.toContain('runDailyCouncilForAllBetaTowns');
  });

  test('campus product API requires campus actor for profile issues and votes', () => {
    const campusSource = read('convex/campus.ts');

    expect(campusSource).toContain('requireInvitedCampusActor');
    expect(campusSource).toContain('actor.tokenIdentifier');
    expect(campusSource).toContain('actor.universityId');
    expect(campusSource).not.toContain(
      "throw new ConvexError('Join the town before posting an issue.')",
    );
  });

  test('public governance reads are scoped to the authenticated campus actor', () => {
    const campusSource = read('convex/campus.ts');

    expect(campusSource).toContain('export const getLatestDailyCouncil = query');
    expect(campusSource).toContain('export const listCampusNews = query');
    expect(campusSource).toContain('const actor = await requireInvitedCampusActor(ctx, args);');
    expect(campusSource).toContain('const universityId = actor.universityId;');
    expect(campusSource).toContain('...campusIdentityArgValidators');
  });

  test('core write paths reserve MVP quotas before protected work', () => {
    const draftSource = read('convex/campusIssueDrafts.ts');
    expect(read('convex/campus.ts')).toContain("reserveCampusQuota(ctx, actor, 'issue_publish'");
    expect(draftSource).toContain('internal.campus.quotas.reserveCampusQuotaMutation');
    expect(draftSource).toContain("kind: 'issue_draft'");
    expect(draftSource.indexOf('reserveCampusQuotaMutation')).toBeLessThan(
      draftSource.indexOf('chatCompletion({'),
    );
    expect(read('convex/campusNpcChats.ts')).toContain(
      "reserveCampusQuota(ctx, actor, 'chat_message'",
    );
    expect(read('convex/campusNpcChats.ts')).toContain('MAX_CHAT_MESSAGE_LENGTH');
  });

  test('development simulated identity is wired through launch smoke flows', () => {
    const identitySource = read('convex/campus/identity.ts');
    const campusSource = read('convex/campus.ts');
    const chatsSource = read('convex/campusNpcChats.ts');
    const draftsSource = read('convex/campusIssueDrafts.ts');
    const adminSource = read('convex/campusAdmin.ts');

    expect(identitySource).toContain('campusIdentityArgValidators');
    expect(campusSource).toContain('...campusIdentityArgValidators');
    expect(chatsSource).toContain('...campusIdentityArgValidators');
    expect(draftsSource).toContain('...campusIdentityArgValidators');
    expect(adminSource).toContain('...campusIdentityArgValidators');
  });

  test('world main entry APIs accept campus identity args and join with actor token when provided', () => {
    const worldSource = read('convex/world.ts');

    expect(worldSource).toContain('...campusIdentityArgValidators');
    expect(worldSource).toContain('resolveWorldActor');
    expect(worldSource).toContain('actor.tokenIdentifier');
    expect(worldSource).toContain('townProfile(ctx.db, actor.tokenIdentifier)');
    expect(worldSource).not.toContain(
      "q.eq('tokenIdentifier', DEFAULT_NAME).eq('universityId', universityId)",
    );
  });

  test('direct publishing and optional private conversation sources retain ownership validation', () => {
    const campusSource = read('convex/campus.ts');

    expect(campusSource).toContain("sourceSessionId: v.optional(v.id('campusNpcChatSessions'))");
    expect(campusSource).toContain('sourceSession.studentToken !== actor.tokenIdentifier');
    expect(campusSource).toContain('privateDraft.studentToken !== actor.tokenIdentifier');
    expect(campusSource).toContain('A publishing request ID is required.');
    expect(campusSource).toContain(
      "q.eq('sessionId', sourceSession._id).eq('status', 'completed')",
    );
    expect(campusSource).toContain("withIndex('bySourceSessionId'");
  });

  test('local bootstrap synchronizes explicit development identity against a loopback backend', () => {
    const setup = read('scripts/setup-local-backend.mjs');
    const compose = read('docker-compose.yml');
    const example = read('.env.example');
    expect(setup).toContain('/api/update_environment_variables');
    expect(setup).toContain('validateLocalConfig');
    expect(example).toContain('TTOWN_ENV=development');
    expect(example).toContain('TTOWN_ALLOW_SIMULATED_IDENTITY=true');
    expect(example).toContain('TTOWN_ALLOW_ANONYMOUS_IDENTITY=false');
    expect(compose).toContain('127.0.0.1:${PORT:-3210}:3210');
    expect(compose).toContain('127.0.0.1:${SITE_PROXY_PORT:-3211}:3211');
    expect(compose).not.toContain('external: true');
    expect(compose).not.toContain(':latest');
  });

  test('frontend container uses Node 22 and locked dependencies without install shell pipes', () => {
    const dockerfile = read('Dockerfile');
    expect(dockerfile).toContain('FROM node:22-bookworm-slim');
    expect(dockerfile).toContain('RUN npm ci');
    expect(dockerfile).toContain('"--strictPort"');
    expect(dockerfile).not.toMatch(/curl[^\n|]*\|\s*(?:ba)?sh/);
    expect(dockerfile).not.toContain('npm install');
    expect(dockerfile).not.toContain('@latest');
    expect(dockerfile).not.toMatch(/\bnpx\b/);
  });
});
