import { introScenes, type IntroScene } from './story';

const KEY = 'ttown:entry-intro:v1';
const MAX_AGE = 24 * 60 * 60 * 1000;
export type IntroProgress = {
  scene: IntroScene;
  phase: 'intro' | 'registration';
  updatedAt: number;
  tokenIdentifier?: string;
};
function storage(): Storage | undefined {
  try {
    return typeof window === 'undefined' ? undefined : window.sessionStorage;
  } catch {
    return undefined;
  }
}
export function readIntroProgress(store = storage(), now = Date.now()): IntroProgress | null {
  try {
    const value: unknown = JSON.parse(store?.getItem(KEY) ?? 'null');
    if (!value || typeof value !== 'object') return null;
    const item = value as Record<string, unknown>;
    if (
      !introScenes.includes(item.scene as IntroScene) ||
      !['intro', 'registration'].includes(String(item.phase)) ||
      typeof item.updatedAt !== 'number' ||
      now - item.updatedAt > MAX_AGE ||
      now < item.updatedAt ||
      (item.tokenIdentifier !== undefined && typeof item.tokenIdentifier !== 'string')
    )
      return null;
    return item as IntroProgress;
  } catch {
    return null;
  }
}
export function saveIntroProgress(
  scene: IntroScene,
  phase: IntroProgress['phase'] = 'intro',
  store = storage(),
) {
  try {
    store?.setItem(
      KEY,
      JSON.stringify({ scene: scene === 'drowsy' ? 'real' : scene, phase, updatedAt: Date.now() }),
    );
  } catch {
    /* Storage is optional. */
  }
}
export function clearIntroProgress(store = storage()) {
  try {
    store?.removeItem(KEY);
  } catch {
    /* Storage is optional. */
  }
}
// Bind the post-registration UI request to the verified account. This is never an access grant.
export function bindIntroRegistration(tokenIdentifier: string, store = storage()): boolean {
  const progress = readIntroProgress(store);
  if (progress?.phase !== 'registration') return false;
  if (progress.tokenIdentifier && progress.tokenIdentifier !== tokenIdentifier) {
    clearIntroProgress(store);
    return false;
  }
  try {
    store?.setItem(KEY, JSON.stringify({ ...progress, tokenIdentifier }));
  } catch {
    /* Optional persistence. */
  }
  return true;
}
