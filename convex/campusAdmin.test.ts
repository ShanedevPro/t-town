import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';

const root = fileURLToPath(new URL('../', import.meta.url));
const read = (path: string) => readFileSync(`${root}${path}`, 'utf8');

describe('campus admin moderation contracts', () => {
  test('issues support soft hide fields', () => {
    const schema = read('convex/campus/schema.ts');

    expect(schema).toContain(
      "visibility: v.optional(v.union(v.literal('visible'), v.literal('hidden')))",
    );
    expect(schema).toContain('hiddenReason: v.optional(v.string())');
    expect(schema).toContain('campusAdminAuditLogs: defineTable');
  });

  test('admin functions require backend admin actor', () => {
    const admin = read('convex/campusAdmin.ts');

    expect(admin).toContain('requireAdminActor');
    expect(admin).toContain('hideIssue');
    expect(admin).toContain('restoreIssue');
    expect(admin).toContain('retryFailedCouncil');
  });

  test('admin council status returns a minimal DTO without stored failure text', () => {
    const admin = read('convex/campusAdmin.ts');
    const councilQuery = admin.slice(
      admin.indexOf('export const listCouncilStatusForAdmin'),
      admin.indexOf('export const retryFailedCouncil'),
    );

    expect(councilQuery).toContain('hasFailure: Boolean(council.failureMessage)');
    expect(councilQuery).not.toContain('return await ctx.db');
  });

  test('ordinary issue flows exclude hidden issues', () => {
    const campus = read('convex/campus.ts');
    const issues = read('convex/campus/issues.ts');

    expect(campus).toContain("issue.visibility !== 'hidden'");
    expect(issues).toContain('isVisibleIssue');
  });
});
