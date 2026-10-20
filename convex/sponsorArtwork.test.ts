import { jest } from '@jest/globals';
import sharp from 'sharp';
import type { Id } from './_generated/dataModel';
import { inspectSponsorArtwork, storeSponsorArtwork } from './sponsorArtwork';

describe('Sponsor artwork decoder', () => {
  test('accepts a complete single-frame 320x120 WebP', async () => {
    const bytes = await sharp({
      create: {
        width: 320,
        height: 120,
        channels: 4,
        background: { r: 47, g: 125, b: 79, alpha: 1 },
      },
    })
      .webp({ quality: 80 })
      .toBuffer();
    await expect(inspectSponsorArtwork(bytes)).resolves.toEqual({
      format: 'webp',
      width: 320,
      height: 120,
    });
  });

  test('rejects a header-only VP8X payload that advertises valid dimensions', async () => {
    await expect(inspectSponsorArtwork(makeVp8xHeader(320, 120))).rejects.toThrow(
      'complete, single-frame',
    );
  });

  test('rejects a valid WebP with the wrong dimensions', async () => {
    const bytes = await sharp({
      create: {
        width: 319,
        height: 120,
        channels: 3,
        background: { r: 0, g: 0, b: 0 },
      },
    })
      .webp()
      .toBuffer();
    await expect(inspectSponsorArtwork(bytes)).rejects.toThrow('320×120 WebP');
  });

  test('stores and registers valid artwork in one Node action', async () => {
    const bytes = await makeValidArtwork();
    const storageId = 'storage-id' as Id<'_storage'>;
    const store = jest
      .fn<(blob: Blob) => Promise<Id<'_storage'>>>()
      .mockResolvedValue(storageId);
    const remove = jest.fn<(id: Id<'_storage'>) => Promise<void>>();
    const runMutation = jest
      .fn<(...args: unknown[]) => Promise<Id<'_storage'>>>()
      .mockResolvedValue(storageId);

    await expect(
      storeSponsorArtwork(
        {
          storage: { store, delete: remove },
          runMutation,
        } as unknown as Parameters<typeof storeSponsorArtwork>[0],
        toArrayBuffer(bytes),
        {
          adminTokenIdentifier: 'demo:release-sponsor',
          adminEmail: 'sponsor@mails.tsinghua.edu.cn',
          adminUniversityId: 'thu_town',
        },
      ),
    ).resolves.toBe(storageId);

    expect(store).toHaveBeenCalledTimes(1);
    const storedBlob = store.mock.calls[0][0];
    expect(storedBlob).toBeInstanceOf(Blob);
    expect(storedBlob.type).toBe('image/webp');
    expect(runMutation).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        storageId,
        adminTokenIdentifier: 'demo:release-sponsor',
      }),
    );
    expect(remove).not.toHaveBeenCalled();
  });

  test('deletes newly stored artwork when registration fails', async () => {
    const bytes = await makeValidArtwork();
    const storageId = 'storage-id' as Id<'_storage'>;
    const remove = jest
      .fn<(id: Id<'_storage'>) => Promise<void>>()
      .mockResolvedValue(undefined);
    const store = jest
      .fn<(blob: Blob) => Promise<Id<'_storage'>>>()
      .mockResolvedValue(storageId);
    const runMutation = jest
      .fn<(...args: unknown[]) => Promise<Id<'_storage'>>>()
      .mockRejectedValue(new Error('registration unavailable'));
    const log = jest.spyOn(console, 'error').mockImplementation(() => undefined);

    try {
      await expect(
        storeSponsorArtwork(
          {
            storage: {
              store,
              delete: remove,
            },
            runMutation,
          } as unknown as Parameters<typeof storeSponsorArtwork>[0],
          toArrayBuffer(bytes),
          {
            adminTokenIdentifier: 'demo:release-sponsor',
            adminEmail: 'sponsor@mails.tsinghua.edu.cn',
            adminUniversityId: 'thu_town',
          },
        ),
      ).rejects.toThrow('Sponsor artwork could not be registered.');
      expect(remove).toHaveBeenCalledWith(storageId);
      expect(log).toHaveBeenCalledWith(
        '[sponsor-artwork:register] registration unavailable',
      );
    } finally {
      log.mockRestore();
    }
  });
});

function makeValidArtwork() {
  return sharp({
    create: {
      width: 320,
      height: 120,
      channels: 4,
      background: { r: 47, g: 125, b: 79, alpha: 1 },
    },
  })
    .webp({ quality: 80 })
    .toBuffer();
}

function toArrayBuffer(bytes: Uint8Array) {
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

function makeVp8xHeader(width: number, height: number) {
  const bytes = new Uint8Array(30);
  bytes.set(new TextEncoder().encode('RIFF'), 0);
  new DataView(bytes.buffer).setUint32(4, 22, true);
  bytes.set(new TextEncoder().encode('WEBPVP8X'), 8);
  new DataView(bytes.buffer).setUint32(16, 10, true);
  writeUint24(bytes, 24, width - 1);
  writeUint24(bytes, 27, height - 1);
  return bytes;
}

function writeUint24(bytes: Uint8Array, offset: number, value: number) {
  bytes[offset] = value & 0xff;
  bytes[offset + 1] = (value >> 8) & 0xff;
  bytes[offset + 2] = (value >> 16) & 0xff;
}
