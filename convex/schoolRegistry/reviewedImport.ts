import type { Doc } from '../_generated/dataModel';
import { reviewedDomainSeed } from './seed';
import { legacyReviewedDomainSeed } from './seed_v1';

export const researchImportVersion = '2026-09-28-v3';
export const newlyApprovedDomains = new Set([
  'mail.bnu.edu.cn',
  'bnu.edu.cn',
  'muc.edu.cn',
  'cufe.edu.cn',
  'email.cufe.edu.cn',
  'student.cumtb.edu.cn',
  'buct.edu.cn',
]);
type DomainValue = Omit<
  Doc<'schoolEmailDomains'>,
  '_id' | '_creationTime' | 'revision' | 'updatedAt'
>;
export const domainImportSeed: DomainValue[] = reviewedDomainSeed.map((row) => ({
  ...row,
  associationStatus: row.associationStatus as 'direct' | 'ambiguous',
  status: row.status as 'approved' | 'pending',
  lastResearchImport: researchImportVersion,
}));

// Canonicalize object keys, but retain array order and every evidence field.
// Approval/notes/source changes, even on revision 1, count as administrator edits.
function canonical(value: unknown): string {
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']';
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    return (
      '{' +
      Object.keys(record)
        .filter((key) => record[key] !== undefined)
        .sort()
        .map((key) => JSON.stringify(key) + ':' + canonical(record[key]))
        .join(',') +
      '}'
    );
  }
  return JSON.stringify(value);
}
const baseline = new Map(legacyReviewedDomainSeed.map((row) => [row.domain, canonical(row)]));
export function matchesReviewedBaseline(row: Doc<'schoolEmailDomains'>): boolean {
  const { _id, _creationTime, revision, updatedAt, lastResearchImport, ...value } = row;
  return revision === 1 && baseline.get(row.domain) === canonical(value);
}

export function reviewReason(domain: string, approved: boolean): string {
  if (newlyApprovedDomains.has(domain))
    return 'Approve: current official account instructions or an explicit portal address establish this exact school domain.';
  return approved
    ? 'Retain prior approval and verified evidence; append v3 research without changing admission policy.'
    : 'Keep pending: contact-only, historical, uncertain, or ambiguous affiliation evidence is insufficient for new admission.';
}

export function planDomainImport(
  existing: Doc<'schoolEmailDomains'>[],
  applyReviewedUpdates: boolean,
) {
  const byDomain = new Map(existing.map((row) => [row.domain, row]));
  const changes: {
    domain: string;
    kind: 'insert' | 'update';
    expectedRevision: number;
    before: Doc<'schoolEmailDomains'> | null;
    after: DomainValue;
    reason: string;
  }[] = [];
  const conflicts: { domain: string; reason: string }[] = [];
  const preservedDecisions: string[] = [];
  for (const seed of domainImportSeed) {
    const before = byDomain.get(seed.domain) ?? null;
    if (before?.lastResearchImport === researchImportVersion) continue;
    if (before && !applyReviewedUpdates) continue;
    if (before && before.schoolId !== seed.schoolId) {
      conflicts.push({
        domain: seed.domain,
        reason:
          'School mapping differs from the review; evidence cannot be assigned automatically.',
      });
      continue;
    }
    let after = seed;
    let reason = reviewReason(seed.domain, seed.status === 'approved');
    if (before && !matchesReviewedBaseline(before)) {
      // A later administrator revision wins for every decision and note.
      // Only append evidence, marking this research pass as consumed so a
      // rerun never restores a pre-edit approval or adds duplicate evidence.
      const { _id, _creationTime, revision, updatedAt, ...value } = before;
      const evidence = new Map(
        [...before.evidence, ...seed.evidence].map((e) => [canonical(e), e]),
      );
      after = {
        ...value,
        evidence: [...evidence.values()],
        lastResearchImport: researchImportVersion,
      };
      reason =
        'Preserve the newer administrator decision and notes; append reviewed v3 evidence only.';
      preservedDecisions.push(seed.domain);
    }
    changes.push({
      domain: seed.domain,
      kind: before ? 'update' : 'insert',
      expectedRevision: before?.revision ?? 0,
      before,
      after,
      reason,
    });
  }
  const projected = new Map(existing.map((row) => [row.domain, row.status]));
  for (const change of changes) projected.set(change.domain, change.after.status);
  return {
    changes,
    conflicts,
    preservedDecisions,
    domainsInserted: changes.filter((c) => c.kind === 'insert').length,
    domainsUpdated: changes.filter((c) => c.kind === 'update').length,
    domains: projected.size,
    approved: [...projected.values()].filter((s) => s === 'approved').length,
    pending: [...projected.values()].filter((s) => s === 'pending').length,
    suspended: [...projected.values()].filter((s) => s === 'suspended').length,
  };
}
