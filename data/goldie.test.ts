import sharp from 'sharp';
import { GOLDIE_TEXTURE, GOLDIE_WAVE_TEXTURE, goldieWaveSpritesheet } from './goldie';

test('wave atlas has real alpha, original palette, locked feet and identical end poses', async () => {
  const seed = await sharp(`public${GOLDIE_TEXTURE}`).ensureAlpha().raw().toBuffer();
  const { data, info } = await sharp(`public${GOLDIE_WAVE_TEXTURE}`)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  expect([info.width, info.height]).toEqual([288, 48]);
  const palette = new Set<string>();
  for (let p = 0; p < seed.length; p += 4)
    if (seed[p + 3]) palette.add(seed.subarray(p, p + 3).toString('hex'));
  for (let i = 0; i < 6; i++) {
    const frame = Buffer.alloc(48 * 48 * 4);
    for (let y = 0; y < 48; y++)
      data.copy(frame, y * 48 * 4, (y * 288 + i * 48) * 4, (y * 288 + i * 48 + 48) * 4);
    if (i === 0 || i === 5) expect(frame).toEqual(seed);
    expect(frame.subarray(39 * 48 * 4)).toEqual(seed.subarray(39 * 48 * 4));
    let transparent = 0;
    for (let p = 0; p < frame.length; p += 4) {
      expect([0, 255]).toContain(frame[p + 3]);
      if (frame[p + 3]) expect(palette.has(frame.subarray(p, p + 3).toString('hex'))).toBe(true);
      else transparent++;
    }
    expect(transparent).toBeGreaterThan(1000);
  }
  expect(goldieWaveSpritesheet.animations!.down).toHaveLength(6);
});
