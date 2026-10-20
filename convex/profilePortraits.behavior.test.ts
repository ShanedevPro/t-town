import sharp from 'sharp';
import { normalizePortrait } from './profilePortraits';
const ab = (b: Buffer) => new Uint8Array(b).buffer;
test.each(['png', 'jpeg', 'webp'] as const)(
  '%s raster decodes, crops, strips metadata and normalizes to 512 WebP',
  async (format) => {
    const source = await sharp({
      create: { width: 800, height: 400, channels: 3, background: '#dcb778' },
    })
      .toFormat(format)
      .withMetadata()
      .toBuffer();
    const result = await normalizePortrait(ab(source), { x: 0.25, y: 0, size: 0.5 });
    const m = await sharp(result).metadata();
    expect(m).toMatchObject({ format: 'webp', width: 512, height: 512 });
    expect(m.exif).toBeUndefined();
    expect(m.icc).toBeUndefined();
  },
);
test('EXIF orientation follows the square preview coordinates', async () => {
  const source = await sharp({
    create: { width: 800, height: 400, channels: 3, background: 'green' },
  })
    .jpeg()
    .withMetadata({ orientation: 6 })
    .toBuffer();
  const result = await normalizePortrait(ab(source), { x: 0, y: 0.25, size: 0.5 });
  expect((await sharp(result).metadata()).width).toBe(512);
});
test('rejects SVG, animation, invalid/truncated rasters, oversize input, and invalid crops', async () => {
  for (const bytes of [
    Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"></svg>'),
    Buffer.from('not an image'),
    Buffer.alloc(5 * 1024 * 1024 + 1),
    Buffer.from('R0lGODlhAQABAIAAAP///wAAACH5BAEAAAAALAAAAAABAAEAAAICRAEAOw==', 'base64'),
  ])
    await expect(normalizePortrait(ab(bytes), { x: 0, y: 0, size: 1 })).rejects.toThrow();
  const image = await sharp({ create: { width: 200, height: 100, channels: 3, background: 'red' } })
    .png()
    .toBuffer();
  for (const crop of [
    { x: -1, y: 0, size: 1 },
    { x: 0, y: 0, size: 1 },
    { x: 0, y: 0, size: NaN },
  ])
    await expect(normalizePortrait(ab(image), crop)).rejects.toThrow();
  await expect(
    normalizePortrait(ab(image.subarray(0, 50)), { x: 0, y: 0, size: 0.5 }),
  ).rejects.toThrow();
  const animated = await sharp(Buffer.concat([Buffer.alloc(300, 255), Buffer.alloc(300, 0)]), {
    raw: { width: 10, height: 20, channels: 3, pageHeight: 10 },
  })
    .webp()
    .toBuffer();
  expect((await sharp(animated, { animated: true }).metadata()).pages).toBe(2);
  await expect(normalizePortrait(ab(animated), { x: 0, y: 0, size: 1 })).rejects.toThrow();
});
