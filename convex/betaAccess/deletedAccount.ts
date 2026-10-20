/** Stable grouping for retained activation history, without retaining an account ID. */
export async function deletedBetaAccountKey(token: string): Promise<string> {
  if (/^deleted-account:[0-9a-f]{64}$/.test(token)) return token;
  const digest = await crypto.subtle.digest(
    'SHA-256', new TextEncoder().encode(`ttown-deleted-beta-account\0${token}`),
  );
  return `deleted-account:${Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('')}`;
}
