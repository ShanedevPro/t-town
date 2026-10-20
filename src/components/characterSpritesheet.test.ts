import { makeStyleBSpritesheet } from '../../data/styleBCharacters';
import {
  getCharacterSpritesheetCacheKey,
  namespaceCharacterSpritesheetData,
} from './characterSpritesheet';

describe('character spritesheet cache', () => {
  test('uses one stable cache key per character and source texture', () => {
    const texture = '/ai-town/assets/characters/style-b/yellow-hoodie.png';
    expect(getCharacterSpritesheetCacheKey('student-yellow-hoodie', texture)).toBe(
      `student-yellow-hoodie|${texture}`,
    );
    expect(getCharacterSpritesheetCacheKey('student-mint-sweatshirt', texture)).not.toBe(
      getCharacterSpritesheetCacheKey('student-yellow-hoodie', texture),
    );
  });

  test('keeps shared frame names independent across character atlases', () => {
    const first = namespaceCharacterSpritesheetData(makeStyleBSpritesheet(), 'first');
    const second = namespaceCharacterSpritesheetData(makeStyleBSpritesheet(), 'second');
    expect(Object.keys(first.frames)).toContain('first:left_1');
    expect(Object.keys(second.frames)).toContain('second:left_1');
    expect(first.animations?.left).toEqual([
      'first:left_0',
      'first:left_1',
      'first:left_2',
      'first:left_1',
    ]);
    expect(second.animations?.left).toEqual([
      'second:left_0',
      'second:left_1',
      'second:left_2',
      'second:left_1',
    ]);
  });
});
