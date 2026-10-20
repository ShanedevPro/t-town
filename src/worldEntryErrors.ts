import {
  toUserFacingError,
  type UserFacingErrorOptions,
} from './userFacingErrors';

export type WorldEntryErrorKind =
  | 'capacity'
  | 'timeout'
  | 'maintenance'
  | 'generic';

export function classifyWorldEntryError(
  error: unknown,
  options: UserFacingErrorOptions = {
    fallback: 'Unable to enter this campus. Please try again.',
  },
): {
  kind: WorldEntryErrorKind;
  message: string;
} {
  const rawMessage = error instanceof Error ? error.message : String(error || '');
  const userFacingError = toUserFacingError(error, options);
  const code = userFacingError.code;
  if (code === 'WORLD_FULL') {
    return { kind: 'capacity', message: userFacingError.message };
  }
  if (code === 'QUERY_WAIT_TIMEOUT') {
    return { kind: 'timeout', message: userFacingError.message };
  }
  if (code === 'WORLD_MAINTENANCE') {
    return { kind: 'maintenance', message: userFacingError.message };
  }

  // Keep legacy message matching while old pending inputs finish during an RC
  // upgrade. New inputs carry the structured codes above.
  if (/only\s+8\s+human players|campus.+full|capacity/i.test(rawMessage)) {
    return { kind: 'capacity', message: userFacingError.message };
  }
  if (/timed out|timeout/i.test(rawMessage)) {
    return { kind: 'timeout', message: userFacingError.message };
  }
  if (/maintenance|stopped by developer|paused/i.test(rawMessage)) {
    return { kind: 'maintenance', message: userFacingError.message };
  }
  return { kind: 'generic', message: userFacingError.message };
}
