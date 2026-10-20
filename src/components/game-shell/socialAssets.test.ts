import { socialAssetPath } from './socialAssets';

describe('Social public asset paths', () => {
  test('stay under the configured application base path', () => {
    expect(socialAssetPath('signal-station/station-idle.png')).toBe(
      '/ai-town/assets/social/signal-station/station-idle.png',
    );
    expect(socialAssetPath('/icons/safety-shield.png')).toBe(
      '/ai-town/assets/social/icons/safety-shield.png',
    );
  });
});
