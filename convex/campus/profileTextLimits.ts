export const PROFILE_FIELD_MAX_CHARACTERS = 120;
export const PROFILE_FIELD_MAX_UTF8_BYTES = 360;
export const PLAYER_DESCRIPTION_MAX_CHARACTERS = 1024;
export const PLAYER_DESCRIPTION_MAX_UTF8_BYTES = 3072;

export type ProfileTextLimitKind = 'characters' | 'utf8Bytes';

export class ProfileTextLimitError extends Error {
  constructor(
    readonly fieldName: string,
    readonly limitKind: ProfileTextLimitKind,
    readonly maximum: number,
  ) {
    super(
      limitKind === 'characters'
        ? `${fieldName} must be ${maximum} characters or fewer`
        : `${fieldName} must be ${maximum} UTF-8 bytes or fewer`,
    );
    this.name = 'ProfileTextLimitError';
  }
}

export function assertProfileFieldTextWithinLimits(value: string, fieldName: string): void {
  assertTextWithinLimits(value, fieldName, {
    maxCharacters: PROFILE_FIELD_MAX_CHARACTERS,
    maxUtf8Bytes: PROFILE_FIELD_MAX_UTF8_BYTES,
  });
}

export function assertPlayerDescriptionWithinLimits(value: string): void {
  assertTextWithinLimits(value, 'Player description', {
    maxCharacters: PLAYER_DESCRIPTION_MAX_CHARACTERS,
    maxUtf8Bytes: PLAYER_DESCRIPTION_MAX_UTF8_BYTES,
  });
}

function assertTextWithinLimits(
  value: string,
  fieldName: string,
  limits: { maxCharacters: number; maxUtf8Bytes: number },
): void {
  if ([...value].length > limits.maxCharacters) {
    throw new ProfileTextLimitError(fieldName, 'characters', limits.maxCharacters);
  }
  if (new TextEncoder().encode(value).byteLength > limits.maxUtf8Bytes) {
    throw new ProfileTextLimitError(fieldName, 'utf8Bytes', limits.maxUtf8Bytes);
  }
}
