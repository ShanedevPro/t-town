import { existsSync, readFileSync } from 'node:fs';

const appSource = readFileSync(new URL('../App.tsx', import.meta.url), 'utf8');
const visitorShellSource = readFileSync(
  new URL('../components/VisitorWorldShell.tsx', import.meta.url),
  'utf8',
);
const worldSource = readFileSync(new URL('../../convex/world.ts', import.meta.url), 'utf8');
const sponsorSource = readFileSync(new URL('../../convex/sponsors.ts', import.meta.url), 'utf8');
const securitySource = readFileSync(
  new URL('../../convex/aiTown/worldSecurity.ts', import.meta.url),
  'utf8',
);

describe('public visitor live preview safety boundary', () => {
  test('uses the existing live town shell and removes the separate exhibition shell', () => {
    expect(appSource).toContain('<VisitorWorldShell');
    expect(appSource).toContain('mode="public"');
    expect(appSource).not.toContain('PublicVisitorWorldShell');
    expect(existsSync(new URL('../components/PublicVisitorWorldShell.tsx', import.meta.url))).toBe(
      false,
    );
    expect(visitorShellSource).toContain('usePublicServerGameState');
  });

  test('exposes only allowlisted public queries and no anonymous write API', () => {
    expect(worldSource).toContain("v.literal('thu_town')");
    expect(worldSource).not.toContain("v.literal('pku_town')");
    expect(worldSource).toContain('export const publicWorldStatusForUniversity = query(');
    expect(worldSource).toContain('export const publicWorldState = query(');
    expect(worldSource).toContain('export const publicGameDescriptions = query(');
    expect(worldSource).not.toContain('export const publicWorldMutation');
    expect(worldSource).not.toContain('export const publicWorldAction');
  });

  test('limits the anonymous supporter feed to active published display fields', () => {
    const publicStart = sponsorSource.indexOf('export const getPublicActiveSponsorCampaigns');
    const publicEnd = sponsorSource.indexOf('async function loadActiveSponsorCampaigns');
    const publicQuery = sponsorSource.slice(publicStart, publicEnd);

    expect(publicStart).toBeGreaterThan(-1);
    expect(publicQuery).toContain('loadActiveSponsorCampaigns');
    expect(publicQuery).not.toContain('requireInvitedCampusActor');
    expect(publicQuery).not.toContain('requireAdminActor');
    expect(sponsorSource).toContain("q.eq('status', 'published')");
    expect(sponsorSource).toContain('selectActiveSponsorCampaigns(published, now)');
    expect(sponsorSource).toContain('buildSponsorCampaignView(');
  });

  test('removes every human player and conversation from the public projection', () => {
    expect(securitySource).toContain('player.human === undefined');
    expect(securitySource).toContain('conversations: []');
    for (const forbidden of ['tokenIdentifier', 'verifiedEmail', 'inProgressOperation']) {
      const publicPreview = securitySource.slice(
        securitySource.indexOf('export function redactWorldForPublicPreview'),
        securitySource.indexOf('export function filterVisibleVisitorDescriptions'),
      );
      expect(publicPreview).not.toContain(forbidden);
    }
  });

  test('keeps registered Visitors on the same NPC-only privacy projection', () => {
    expect(securitySource).toContain('return redactWorldForPublicPreview(world);');
  });
});
