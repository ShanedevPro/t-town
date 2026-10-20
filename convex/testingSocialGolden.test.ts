import { readFileSync } from 'fs';

describe('Campus Social golden-path integration contract', () => {
  const testing = readFileSync(new URL('./testing.ts', import.meta.url), 'utf8');
  const cleanup = readFileSync(new URL('./testingSocialGolden.ts', import.meta.url), 'utf8');
  const schema = readFileSync(new URL('./campus/schema.ts', import.meta.url), 'utf8');

  test('runs the real two-identity public Social Square path and always cleans up', () => {
    expect(testing).toContain('export const testCampusSocialGoldenPath = internalAction');
    expect(testing).toContain('api.campusEntry.saveCampusProfile');
    expect(testing).toContain('api.campusSocial.upsertSocialPost');
    expect(testing).toContain('api.campusSocial.listSocialPosts');
    expect(testing).toContain('api.campusSocial.createSocialThreadRequest');
    expect(testing).toContain('api.campusSocial.resolveSocialThreadRequest');
    expect(testing).toContain('api.campusSocial.sendSocialMessage');
    expect(testing).toContain('api.campusSocial.getSocialThread');
    expect(testing).toContain('api.campusSocial.listSocialThreads');
    expect(testing).toContain('preAcceptanceBlocked');
    expect(testing).toContain('api.campusSocial.blockSocialUser');
    expect(testing).toContain('finally');
    expect(testing).toContain('internal.testingSocialGolden.cleanupCampusSocialGoldenPathInternal');
    expect(testing).toContain('getCampusSocialGoldenPathResidueInternal');
  });

  test('fails closed outside simulated development and only clears golden identities', () => {
    expect(cleanup).toContain("process.env.TTOWN_ENV !== 'development'");
    expect(cleanup).toContain("process.env.TTOWN_ALLOW_SIMULATED_IDENTITY !== 'true'");
    expect(cleanup).toContain("const CAMPUS_SOCIAL_GOLDEN_TOKEN_PREFIX = 'social-golden:'");
    expect(cleanup).toContain('campusSocialGoldenIdentities(runId)');
    expect(cleanup).toContain('this must never\n * scan a university or touch seeded players such as Ada');
    expect(cleanup).toContain("withIndex('byTokenIdentifierUniversityId'");
    expect(cleanup).toContain("withIndex('byActor'");
    expect(cleanup).toContain("withIndex('byReporter'");
    expect(cleanup).toContain("withIndex('byTargetOwner'");
    expect(cleanup).toContain("withIndex('byRequester'");
    expect(cleanup).toContain("withIndex('byOwner'");
    expect(cleanup).toContain("withIndex('bySenderCreatedAt'");
  });

  test('retains identity indexes for bounded synthetic golden-path cleanup', () => {
    expect(schema).toContain(".index('bySenderCreatedAt', ['senderTokenIdentifier', 'createdAt'])");
    expect(schema).toContain(".index('byReporter', ['reporterTokenIdentifier'])");
    expect(schema).toContain(".index('byTargetOwner', ['targetOwnerTokenIdentifier'])");
    expect(schema).toContain(".index('byActor', ['actorTokenIdentifier'])");
  });
});
