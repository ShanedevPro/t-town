import { readFileSync } from 'fs';
import { join } from 'path';
import {
  isBrowserQaTokenIdentifier,
  isReleaseQaTokenIdentifier,
} from './aiTown/browserQaIdentity';
import { Player, playerInputs } from './aiTown/player';

const readSource = (path: string) => readFileSync(join(process.cwd(), path), 'utf8');

describe('browser QA player cleanup', () => {
  test('matches only isolated rc, core, and release browser identities', () => {
    expect(isBrowserQaTokenIdentifier('demo:rc-123@mails.tsinghua.edu.cn')).toBe(true);
    expect(isBrowserQaTokenIdentifier('demo:core-123@mails.tsinghua.edu.cn')).toBe(true);
    expect(isBrowserQaTokenIdentifier('demo:release-123@mails.tsinghua.edu.cn')).toBe(true);
    expect(isBrowserQaTokenIdentifier('demo:ada@mails.tsinghua.edu.cn')).toBe(false);
    expect(isBrowserQaTokenIdentifier('https://clerk.example|user_123')).toBe(false);
    expect(isBrowserQaTokenIdentifier(undefined)).toBe(false);
  });

  test('accepts only the exact high-entropy server-bound administrator QA token', () => {
    const adminToken = 'qa-admin-token-0123456789abcdef0123456789abcdef';
    const env = { TTOWN_SIMULATED_ADMIN_TOKEN_IDENTIFIER: adminToken };

    expect(isBrowserQaTokenIdentifier(adminToken, env)).toBe(true);
    expect(isBrowserQaTokenIdentifier(`${adminToken}-attacker`, env)).toBe(false);
    expect(
      isBrowserQaTokenIdentifier('short', {
        TTOWN_SIMULATED_ADMIN_TOKEN_IDENTIFIER: 'short',
      }),
    ).toBe(false);
  });

  test('recognizes only the high-entropy release token shape', () => {
    const releaseToken = `qa:release:v1:${'a'.repeat(64)}`;

    expect(isReleaseQaTokenIdentifier(releaseToken)).toBe(true);
    expect(isReleaseQaTokenIdentifier(`${releaseToken}0`)).toBe(false);
    expect(isReleaseQaTokenIdentifier('qa:release:v1:short')).toBe(false);
    expect(isBrowserQaTokenIdentifier(releaseToken)).toBe(false);
  });

  test('removes browser QA players through the ordered engine input only', () => {
    const corePlayer = makePlayer('p:1', 'demo:core-123@mails.tsinghua.edu.cn');
    const releasePlayer = makePlayer('p:2', 'demo:release-123@mails.tsinghua.edu.cn');
    const realPlayer = makePlayer('p:3', 'https://clerk.example|user_123');
    const npc = makePlayer('p:4');
    const game = {
      world: {
        players: new Map([
          [corePlayer.id, corePlayer],
          [releasePlayer.id, releasePlayer],
          [realPlayer.id, realPlayer],
          [npc.id, npc],
        ]),
        conversations: new Map(),
      },
    } as any;

    expect(
      playerInputs.cleanupBrowserQaPlayers.handler(game, 2_000, {
        requestId: 'release:test:after',
        tokenIdentifier: 'demo:release-123@mails.tsinghua.edu.cn',
      }),
    ).toEqual({ removed: 1 });
    expect([...game.world.players.keys()]).toEqual([corePlayer.id, realPlayer.id, npc.id]);
  });

  test('keeps cleanup internal, development-only, and request-idempotent', () => {
    const testingSource = readSource('convex/testing.ts');

    expect(testingSource).toContain(
      'export const cleanupBrowserQaPlayersInternal = internalMutation',
    );
    expect(testingSource).toContain('export const browserQaPlayerCountInternal = internalQuery');
    expect(testingSource).toContain('export const browserQaCleanupStateInternal = internalQuery');
    expect(testingSource).toContain('export const cleanupBrowserQaDataInternal = internalMutation');
    expect(testingSource).not.toContain('export const cleanupBrowserQaPlayersInternal = mutation');
    expect(testingSource).toContain("process.env.TTOWN_ENV !== 'development'");
    expect(testingSource).toContain("process.env.TTOWN_ALLOW_SIMULATED_IDENTITY !== 'true'");
    expect(testingSource).toContain(
      'process.env.TTOWN_SIMULATED_USER_TOKEN_IDENTIFIER?.trim()',
    );
    expect(testingSource).toContain('configuredUserToken === tokenIdentifier');
    expect(testingSource).toMatch(/\.eq\('ownerTokenIdentifier', BROWSER_QA_CLEANUP_OWNER\)/);
    expect(testingSource).toMatch(/\.eq\('name', 'cleanupBrowserQaPlayers'\)/);
    expect(testingSource).toContain('input.args.requestId === args.requestId');
    expect(testingSource).toContain('input.args.tokenIdentifier === args.tokenIdentifier');
    expect(testingSource).toContain('return existingInput._id');
    expect(testingSource).toContain(".eq('studentToken', args.tokenIdentifier)");
    expect(testingSource).toContain("q.eq(q.field('authorTokenIdentifier'), args.tokenIdentifier)");
    expect(testingSource).toContain("q.eq(q.field('tokenIdentifier'), args.tokenIdentifier)");
    expect(testingSource).toContain("issue.status !== 'active'");
    expect(testingSource).toContain('councilIssueIds.has(issue._id)');
    expect(testingSource).toContain("vote.voteType === 'support' ? 'supportCount' : 'opposeCount'");
    expect(testingSource).toContain("q.eq(q.field('human'), args.tokenIdentifier)");
  });
});

function makePlayer(id: `p:${number}`, human?: string) {
  return new Player({
    id,
    human,
    lastInput: 1_000,
    position: { x: 1, y: 1 },
    facing: { dx: 0, dy: 1 },
    speed: 0,
  });
}
