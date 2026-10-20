import { toast } from 'react-toastify';
import {
  logDevelopmentError,
  toUserFacingError,
  type UserFacingError,
  type UserFacingErrorOptions,
} from './userFacingErrors';

export type ToastResult<T> =
  | {
      ok: true;
      value: T;
    }
  | {
      ok: false;
      error: UserFacingError;
    };

export async function toastOnError<T>(
  promise: Promise<T>,
  options: UserFacingErrorOptions = {
    fallback: 'Unable to complete this action. Please try again.',
  },
): Promise<ToastResult<T>> {
  try {
    return {
      ok: true,
      value: await promise,
    };
  } catch (error: unknown) {
    logDevelopmentError('action', error);
    const userFacingError = toUserFacingError(error, options);
    toast.error(userFacingError.message);
    return {
      ok: false,
      error: userFacingError,
    };
  }
}
