import { readFileSync } from 'node:fs';
import sharp, { type OutputInfo } from 'sharp';
import { campusResidents } from '../../../data/campusResidents';
import { getResidentArtwork, residentArtwork } from './residentArtwork';

describe('resident showcase assets', () => {
  test('all nine residents have seven complete transparent static states and five controls', async () => {
    expect(Object.values(residentArtwork).every((art) => art.interactive)).toBe(true);
    const urls = Object.values(residentArtwork).flatMap((art) => {
      expect(Object.keys(art.interactive!.actions)).toHaveLength(5);
      return Object.values(art.interactive!.states);
    });
    expect(new Set(urls).size).toBe(63);
    for (const url of urls) {
      const asset = readFileSync(
        new URL('../../../public' + url.replace('/ai-town', ''), import.meta.url),
      );
      const metadata = await sharp(asset).metadata();
      expect([metadata.width, metadata.height, metadata.hasAlpha]).toEqual([800, 1800, true]);
      const { data, info } = (await sharp(asset)
        .ensureAlpha()
        .raw()
        .toBuffer({ resolveWithObject: true })) as unknown as { data: Buffer; info: OutputInfo };
      // Scan every edge pixel, but avoid over 100,000 individual Jest matcher calls.
      const opaqueColumn = Array.from({ length: info.width }, (_, x) => x).findIndex(
        (x) => data[x * 4 + 3] !== 0 || data[((info.height - 1) * info.width + x) * 4 + 3] !== 0,
      );
      expect(opaqueColumn).toBe(-1);
    }
  });
  test('covers the actual nine resident IDs without a user showcase', () => {
    expect(Object.keys(residentArtwork).sort()).toEqual(campusResidents.map((r) => r.key).sort());
    expect(getResidentArtwork('student-yellow-hoodie')).toBeUndefined();
    expect(residentArtwork['resident:tangmi'].caption.zh).toBe('把今天的故事，说给我听。');
  });
  test('ships generated square avatars and full-body art with transparent padding', async () => {
    for (const resident of campusResidents) {
      const slug = resident.key.replace('resident:', '');
      const base = new URL(`../../../public/assets/characters/showcase/${slug}`, import.meta.url);
      const avatarUrl = residentArtwork[resident.key].avatarUrl;
      expect(avatarUrl).toContain(`/avatars/${resident.avatar}`);
      const avatar = readFileSync(
        new URL(`../../../public${avatarUrl.replace('/ai-town', '')}`, import.meta.url),
      );
      const face = await sharp(avatar).metadata();
      expect([face.width, face.height]).toEqual([512, 512]);
      expect((await sharp(avatar).stats()).isOpaque).toBe(true);
      const buffer = readFileSync(`${base.pathname}.webp`);
      const body = await sharp(buffer).metadata();
      expect(body.hasAlpha).toBe(true);
      expect(body.height).toBeGreaterThan(1500);
      const pixels = (await sharp(buffer)
        .ensureAlpha()
        .raw()
        .toBuffer({ resolveWithObject: true })) as unknown as { data: Buffer; info: OutputInfo };
      const data = pixels.data;
      const info = pixels.info;
      // Scan every edge pixel, but avoid over 100,000 individual Jest matcher calls.
      const opaqueColumn = Array.from({ length: info.width }, (_, x) => x).findIndex(
        (x) => data[x * 4 + 3] !== 0 || data[((info.height - 1) * info.width + x) * 4 + 3] !== 0,
      );
      expect(opaqueColumn).toBe(-1);
    }
  });
});
