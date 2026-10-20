import { jest } from '@jest/globals';
import { registerBackgroundMusic } from './backgroundMusic';

describe('registerBackgroundMusic', () => {
  test('does not add the same background alias more than once', () => {
    const add = jest.fn((_alias: string, _url: string) => ({ loop: false }));
    const remove = jest.fn();
    let exists = false;
    const soundRegistry = {
      add: jest.fn((alias: string, url: string) => {
        exists = true;
        return add(alias, url);
      }),
      exists: jest.fn(() => exists),
      remove,
    };
    const registration = { url: undefined as string | undefined };

    registerBackgroundMusic(soundRegistry, registration, 'town.mp3');
    registerBackgroundMusic(soundRegistry, registration, 'town.mp3');

    expect(soundRegistry.exists).toHaveBeenCalledWith('background', false);
    expect(soundRegistry.add).toHaveBeenCalledTimes(1);
    expect(soundRegistry.add).toHaveBeenCalledWith('background', 'town.mp3');
    expect(remove).not.toHaveBeenCalled();
  });

  test('removes the previous alias before registering a new URL', () => {
    const soundRegistry = {
      add: jest.fn(() => ({ loop: false })),
      exists: jest.fn(() => false),
      remove: jest.fn(),
    };
    const registration = { url: 'old-town.mp3' as string | undefined };

    registerBackgroundMusic(soundRegistry, registration, 'new-town.mp3');

    expect(soundRegistry.remove).toHaveBeenCalledWith('background');
    expect(soundRegistry.add).toHaveBeenCalledWith('background', 'new-town.mp3');
    expect(registration.url).toBe('new-town.mp3');
  });
});
