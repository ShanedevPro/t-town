const configuredBaseUrl = import.meta.env?.BASE_URL ?? '/ai-town/';
const appBaseUrl = configuredBaseUrl.endsWith('/') ? configuredBaseUrl : `${configuredBaseUrl}/`;

/** Resolve Social Square public assets under the app's configured Vite base path. */
export function socialAssetPath(relativePath: string) {
  return `${appBaseUrl}assets/social/${relativePath.replace(/^\/+/, '')}`;
}
