/**
 * Resolves the opt-in UI V2 build flag.
 *
 * Vite exposes environment values as strings, so accepting only the exact
 * literal keeps accidental values such as "1", "TRUE", or whitespace-wrapped
 * strings from enabling an unfinished interface.
 */
export function resolveTtownUiV2(value: unknown): boolean {
  return value === 'true';
}
