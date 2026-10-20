import {
  createSponsorScheduleDefaults,
  fromCampusDateTimeInput,
  hasWebpSignature,
  SPONSOR_ARTWORK_MAX_BYTES,
  toCampusDateTimeInput,
  validateSponsorArtworkMetadata,
} from './sponsorAdmin';

describe('sponsor admin helpers', () => {
  test('validates WebP type, signature, size, and exact dimensions', () => {
    const valid = {
      type: 'image/webp',
      size: 100_000,
      width: 320,
      height: 120,
      hasWebpSignature: true,
    };

    expect(validateSponsorArtworkMetadata(valid)).toBeNull();
    expect(validateSponsorArtworkMetadata({ ...valid, type: 'image/png' })).toBe('type');
    expect(validateSponsorArtworkMetadata({ ...valid, hasWebpSignature: false })).toBe('type');
    expect(validateSponsorArtworkMetadata({ ...valid, size: SPONSOR_ARTWORK_MAX_BYTES + 1 })).toBe(
      'size',
    );
    expect(validateSponsorArtworkMetadata({ ...valid, width: 319 })).toBe('dimensions');
  });

  test('recognizes the RIFF WEBP file signature', () => {
    expect(hasWebpSignature(asciiBytes('RIFF0000WEBP'))).toBe(true);
    expect(hasWebpSignature(asciiBytes('RIFF0000PNG '))).toBe(false);
    expect(hasWebpSignature(new Uint8Array(4))).toBe(false);
  });

  test('converts datetime-local values using UTC+8 campus time', () => {
    const timestamp = Date.UTC(2026, 7, 2, 12, 30);

    expect(toCampusDateTimeInput(timestamp)).toBe('2026-08-02T20:30');
    expect(fromCampusDateTimeInput('2026-08-02T20:30')).toBe(timestamp);
    expect(Number.isNaN(fromCampusDateTimeInput('2026-02-30T20:30'))).toBe(true);
  });

  test('creates a seven-day schedule rounded to the next 15 minutes', () => {
    const defaults = createSponsorScheduleDefaults(Date.UTC(2026, 7, 2, 12, 7));

    expect(defaults).toEqual({
      startsAt: '2026-08-02T20:15',
      endsAt: '2026-08-09T20:15',
    });
  });
});

function asciiBytes(value: string) {
  return Uint8Array.from(Array.from(value).map((character) => character.charCodeAt(0)));
}
