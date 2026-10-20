export const worldInputErrorCodes = [
  'WORLD_FULL',
  'WORLD_MAINTENANCE',
  'PROFILE_REQUIRED',
  'ALREADY_JOINED',
  'WORLD_NO_SPAWN',
  'NPC_APPROACH_UNREACHABLE',
] as const;

export type WorldInputErrorCode = (typeof worldInputErrorCodes)[number];

export class WorldInputError extends Error {
  constructor(
    public readonly code: WorldInputErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'WorldInputError';
  }
}
