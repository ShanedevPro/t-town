import { readFileSync } from 'fs';

const source = readFileSync(new URL('./campusEntry.ts', import.meta.url), 'utf8');

describe('campus entry Convex API contract', () => {
  test('exposes entry-state query and profile/request mutations', () => {
    expect(source).toContain('export const getEntryState = query');
    expect(source).toContain('export const saveCampusProfile = mutation');
    expect(source).toContain('export const requestCampus = mutation');
  });

  test('uses token identifier as the one-profile-per-user lookup key', () => {
    expect(source).toContain(".withIndex('byTokenIdentifier'");
  });

  test('derives campus identity from verified email helpers instead of client-selected campus', () => {
    expect(source).toContain('buildCampusProfileRecord');
    expect(source).toContain('buildCampusRequestRecord');
    expect(source).toContain('classification.homeUniversityId');
    expect(source).toContain('classification.affiliationType');
    expect(source).toContain('disciplineFactionForAcademicField(profile.academicField)');
  });

  test('round-trips the optional residential college separately from the academic unit', () => {
    expect(source).toContain('residentialCollege: v.optional(v.string())');
    expect(source).toContain('residentialCollege: args.residentialCollege');
    expect(source).toContain("residentialCollege: profile.residentialCollege ?? ''");
    expect(source).toContain(
      'profile.residentialCollege ? { residentialCollege: profile.residentialCollege } : {}',
    );
  });
});
