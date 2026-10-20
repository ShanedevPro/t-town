const CAMPUS_UTC_OFFSET_MS = 8 * 60 * 60 * 1_000;

export const SPONSOR_ARTWORK_MAX_BYTES = 150 * 1_024;
export const SPONSOR_ARTWORK_WIDTH = 320;
export const SPONSOR_ARTWORK_HEIGHT = 120;

export type SponsorArtworkValidationCode = 'type' | 'size' | 'dimensions' | 'unreadable';

export type SponsorArtworkMetadata = {
  type: string;
  size: number;
  width: number;
  height: number;
  hasWebpSignature: boolean;
};

export function validateSponsorArtworkMetadata(
  metadata: SponsorArtworkMetadata,
): SponsorArtworkValidationCode | null {
  if (metadata.type.toLowerCase() !== 'image/webp' || !metadata.hasWebpSignature) {
    return 'type';
  }
  if (metadata.size <= 0 || metadata.size > SPONSOR_ARTWORK_MAX_BYTES) {
    return 'size';
  }
  if (metadata.width !== SPONSOR_ARTWORK_WIDTH || metadata.height !== SPONSOR_ARTWORK_HEIGHT) {
    return 'dimensions';
  }
  return null;
}

export function hasWebpSignature(bytes: Uint8Array) {
  return (
    bytes.length >= 12 && readAscii(bytes, 0, 4) === 'RIFF' && readAscii(bytes, 8, 4) === 'WEBP'
  );
}

export async function inspectSponsorArtworkFile(file: File) {
  const header = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  const dimensions = await readImageDimensions(file);
  const metadata: SponsorArtworkMetadata = {
    type: file.type || 'application/octet-stream',
    size: file.size,
    width: dimensions.width,
    height: dimensions.height,
    hasWebpSignature: hasWebpSignature(header),
  };
  return {
    metadata,
    validationCode: validateSponsorArtworkMetadata(metadata),
  };
}

export function toCampusDateTimeInput(timestamp: number) {
  if (!Number.isFinite(timestamp)) return '';
  return new Date(timestamp + CAMPUS_UTC_OFFSET_MS).toISOString().slice(0, 16);
}

export function fromCampusDateTimeInput(value: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value);
  if (!match) return Number.NaN;
  const [, yearText, monthText, dayText, hourText, minuteText] = match;
  const year = Number(yearText);
  const month = Number(monthText);
  const day = Number(dayText);
  const hour = Number(hourText);
  const minute = Number(minuteText);
  const shiftedTimestamp = Date.UTC(year, month - 1, day, hour, minute);
  const shiftedDate = new Date(shiftedTimestamp);
  if (
    shiftedDate.getUTCFullYear() !== year ||
    shiftedDate.getUTCMonth() !== month - 1 ||
    shiftedDate.getUTCDate() !== day ||
    shiftedDate.getUTCHours() !== hour ||
    shiftedDate.getUTCMinutes() !== minute
  ) {
    return Number.NaN;
  }
  return shiftedTimestamp - CAMPUS_UTC_OFFSET_MS;
}

export function createSponsorScheduleDefaults(now = Date.now()) {
  const interval = 15 * 60 * 1_000;
  const startsAt = Math.ceil(now / interval) * interval;
  return {
    startsAt: toCampusDateTimeInput(startsAt),
    endsAt: toCampusDateTimeInput(startsAt + 7 * 24 * 60 * 60 * 1_000),
  };
}

function readImageDimensions(file: File): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const image = new Image();
    const release = () => URL.revokeObjectURL(objectUrl);
    image.onload = () => {
      const dimensions = { width: image.naturalWidth, height: image.naturalHeight };
      release();
      resolve(dimensions);
    };
    image.onerror = () => {
      release();
      reject(new Error('Unable to decode sponsor artwork.'));
    };
    image.src = objectUrl;
  });
}

function readAscii(bytes: Uint8Array, offset: number, length: number) {
  return String.fromCharCode(...bytes.slice(offset, offset + length));
}
