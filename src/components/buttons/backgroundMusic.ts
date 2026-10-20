export const backgroundAlias = 'background';

export type BackgroundSoundRegistry = {
  add: (alias: string, url: string) => { loop: boolean };
  exists: (alias: string, assert?: boolean) => boolean;
  remove: (alias: string) => unknown;
};

export function registerBackgroundMusic(
  soundRegistry: BackgroundSoundRegistry,
  registration: { url?: string },
  musicUrl: string,
) {
  if (registration.url && registration.url !== musicUrl) {
    soundRegistry.remove(backgroundAlias);
    registration.url = undefined;
  }

  if (!soundRegistry.exists(backgroundAlias, false)) {
    soundRegistry.add(backgroundAlias, musicUrl).loop = true;
    registration.url = musicUrl;
  }
}
