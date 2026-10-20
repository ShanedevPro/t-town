import { customSocialTag, normalizeSocialTags, socialTagLabel } from './socialTags';

describe('social card tags', () => {
  test('keeps custom text unchanged across languages while translating presets', () => {
    const tags = normalizeSocialTags(['study', customSocialTag(' #校园摄影 📷 ')]);
    expect(tags).toEqual(['study', 'custom:校园摄影 📷']);
    expect(tags.map((tag) => socialTagLabel(tag, 'zh'))).toEqual(['自习', '校园摄影 📷']);
    expect(tags.map((tag) => socialTagLabel(tag, 'en'))).toEqual(['Study', '校园摄影 📷']);
    expect(normalizeSocialTags(tags)).toEqual(tags);
  });

  test('deduplicates preset labels and custom text, including case and spacing', () => {
    expect(normalizeSocialTags(['music', 'custom:音乐', 'custom:MUSIC'])).toEqual(['music']);
    expect(normalizeSocialTags(['custom:Film  club', 'custom:film club'])).toEqual([
      'custom:Film club',
    ]);
  });

  test('validates the combined count, empty values and per-tag Unicode length', () => {
    expect(() => normalizeSocialTags(['study', 'food', 'travel', 'custom:Photography'])).toThrow(
      'socialTags.limit',
    );
    expect(() => normalizeSocialTags(['custom: # '])).toThrow('socialTags.empty');
    expect(() => normalizeSocialTags(['custom:' + 'a'.repeat(25)])).toThrow('socialTags.length');
    expect(normalizeSocialTags(['custom:' + '📷'.repeat(24)])).toHaveLength(1);
    expect(normalizeSocialTags(['custom:👩‍🎨 Painting'])).toHaveLength(1);
  });
});
