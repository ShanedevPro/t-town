export const goldieDraftKey = (accountKey: string) => `ttown:goldie:draft:v1:${accountKey}`;
export function clearGoldieDraft(accountKey: string, storage?: Pick<Storage, 'removeItem'>) {
  try {
    const target = storage ?? window.localStorage;
    target.removeItem(goldieDraftKey(accountKey));
    if ('length' in target && 'key' in target) {
      const local = target as Storage;
      const keys = Array.from({ length: local.length }, (_, i) => local.key(i));
      for (const key of keys)
        if (
          (key?.startsWith('ttown:goldie:quests:') && key.includes(`:${accountKey}:`)) ||
          key?.startsWith(`ttown:forum:v1:${accountKey}:`) ||
          key?.startsWith(`ttown:draft:v2:${accountKey}:`) ||
          key?.startsWith(`ttown:goldie:pending:v2:${accountKey}:`) ||
          key?.startsWith(`ttown:issue-editor:v2:${accountKey}:`) ||
          key?.startsWith(`ttown:issue-editor:v1:${accountKey}:`)
        )
          local.removeItem(key);
    }
  } catch {
    /* Account deletion must continue when browser storage is unavailable. */
  }
}
