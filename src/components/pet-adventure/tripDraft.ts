export type PetTripDraft = {
  instruction: string;
  planRevision?: number;
  spendCap: number;
  packedSupplyItemIds: string[];
  keepsakeAcquisitionId?: string;
  publicEncounters: boolean;
};
export const emptyTripDraft = (): PetTripDraft => ({
  instruction: '',
  spendCap: 0,
  packedSupplyItemIds: [],
  publicEncounters: false,
});
/** Local draft metadata must not cross the strict startTrip argument boundary. */
export function tripDepartureFields(draft: PetTripDraft) {
  return {
    instruction: draft.instruction,
    spendCap: draft.spendCap,
    packedSupplyItemIds: [] as string[],
    keepsakeAcquisitionId: draft.keepsakeAcquisitionId,
    publicEncounters: draft.publicEncounters,
  };
}
export function readTripDraft(key: string): PetTripDraft {
  try {
    const value: unknown = JSON.parse(sessionStorage.getItem(key) ?? 'null');
    if (!value || typeof value !== 'object' || Array.isArray(value)) return emptyTripDraft();
    const saved = value as Record<string, unknown>;
    if (saved.version !== 1 || typeof saved.savedAt !== 'number') return emptyTripDraft();
    return {
      planRevision:
        typeof saved.planRevision === 'number' &&
        Number.isSafeInteger(saved.planRevision) &&
        saved.planRevision >= 0
          ? saved.planRevision
          : undefined,
      instruction: Array.from(typeof saved.instruction === 'string' ? saved.instruction : '')
        .slice(0, 300)
        .join(''),
      spendCap:
        typeof saved.spendCap === 'number' && [0, 5, 10, 20].includes(saved.spendCap)
          ? saved.spendCap
          : 0,
      // Old drafts may contain supplies. New trips never reserve them.
      packedSupplyItemIds: [],
      keepsakeAcquisitionId:
        typeof saved.keepsakeAcquisitionId === 'string' ? saved.keepsakeAcquisitionId : undefined,
      publicEncounters: saved.publicEncounters === true,
    };
  } catch {
    return emptyTripDraft();
  }
}
export function saveTripDraft(key: string, draft: PetTripDraft) {
  try {
    sessionStorage.setItem(
      key,
      JSON.stringify({ version: 1, ...draft, packedSupplyItemIds: [], savedAt: Date.now() }),
    );
  } catch {
    /* Session storage may be disabled; the open form still works. */
  }
}
