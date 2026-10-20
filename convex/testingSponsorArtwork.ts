'use node';

import sharp from 'sharp';
import { internalAction } from './_generated/server';
import { inspectSponsorArtwork } from './sponsorArtwork';

export const testArtworkDecoder = internalAction({
  args: {},
  handler: async () => {
    const valid = await sharp({
      create: {
        width: 320,
        height: 120,
        channels: 4,
        background: { r: 47, g: 125, b: 79, alpha: 1 },
      },
    })
      .webp({ quality: 80 })
      .toBuffer();
    const accepted = await inspectSponsorArtwork(valid);

    let headerOnlyRejected = false;
    try {
      await inspectSponsorArtwork(makeHeaderOnlyWebp());
    } catch {
      headerOnlyRejected = true;
    }
    if (!headerOnlyRejected) throw new Error('Header-only Sponsor artwork was accepted.');
    return { accepted, headerOnlyRejected };
  },
});

function makeHeaderOnlyWebp() {
  const bytes = new Uint8Array(30);
  bytes.set(new TextEncoder().encode('RIFF'), 0);
  new DataView(bytes.buffer).setUint32(4, 22, true);
  bytes.set(new TextEncoder().encode('WEBPVP8X'), 8);
  new DataView(bytes.buffer).setUint32(16, 10, true);
  writeUint24(bytes, 24, 319);
  writeUint24(bytes, 27, 119);
  return bytes;
}

function writeUint24(bytes: Uint8Array, offset: number, value: number) {
  bytes[offset] = value & 0xff;
  bytes[offset + 1] = (value >> 8) & 0xff;
  bytes[offset + 2] = (value >> 16) & 0xff;
}
