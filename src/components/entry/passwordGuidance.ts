// Mirrors the production Clerk password policy verified on 2026-10-10.
// Clerk remains authoritative, including compromised-password rejection.
export const NEW_PASSWORD_MIN_LENGTH = 15;

export function passwordCharacterCount(password: string) {
  return Array.from(password).length;
}

export function getNewPasswordLengthIssue({
  mode,
  phase,
  password,
  newPassword,
}: {
  mode: 'register' | 'login' | 'forgot_password';
  phase: 'credentials' | 'email_code' | 'second_factor_code' | 'reset_code';
  password: string;
  newPassword: string;
}) {
  const candidate = phase === 'reset_code'
    ? newPassword
    : mode === 'register' && phase === 'credentials' ? password : null;
  if (candidate === null) return null;
  const count = passwordCharacterCount(candidate);
  return count < NEW_PASSWORD_MIN_LENGTH ? { minimum: NEW_PASSWORD_MIN_LENGTH, count } : null;
}
