import { readFileSync } from 'fs';

const campusSource = readFileSync(new URL('./campus.ts', import.meta.url), 'utf8');
const worldSource = readFileSync(new URL('./world.ts', import.meta.url), 'utf8');
const draftSource = readFileSync(new URL('./campusIssueDrafts.ts', import.meta.url), 'utf8');

describe('multi-university Convex API contract', () => {
  test('exposes university town list and detail queries while preserving default town query', () => {
    expect(campusSource).toContain('export const listUniversityTowns = query');
    expect(campusSource).toContain('export const getUniversityTown = query');
    expect(campusSource).toContain('export const getDefaultTown = query');
  });

  test('student profile options expose registered university towns', () => {
    expect(campusSource).toContain('universityTowns');
    expect(campusSource).toContain('listConfiguredUniversityTownConfigs');
  });

  test('legacy profile writes derive stage from the declared profile role', () => {
    expect(campusSource).toContain('resolveCampusProfileStage(');
    expect(campusSource).toContain('args.profileRole');
  });

  test('joinWorld accepts optional universityId without breaking old worldId-only calls', () => {
    expect(worldSource).toContain('universityId: v.optional(v.string())');
    expect(worldSource).toContain('resolveUniversityId(args.universityId)');
    expect(worldSource).toContain(".eq('universityId', universityId)");
  });

  test('issue drafting uses registry town labels instead of raw ids in prompts', () => {
    expect(draftSource).toContain('getConfiguredUniversityTownConfig');
    expect(draftSource).toContain('getUniversityPromptName');
    expect(draftSource).not.toContain("townName: args.universityId ?? 'default_town'");
  });
});
