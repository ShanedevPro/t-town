import { getNewPasswordLengthIssue, passwordCharacterCount } from './passwordGuidance';

const input = { mode: 'register', phase: 'credentials', password: 'short', newPassword: '' } as const;

test('registration reports its actual length before creating a provider account', () => {
  expect(getNewPasswordLengthIssue(input)).toEqual({ minimum: 15, count: 5 });
  expect(getNewPasswordLengthIssue({ ...input, password: 'memorablephrase' })).toBeNull();
});

test('password reset applies the new-password rule in both reset entry paths', () => {
  for (const mode of ['forgot_password', 'login'] as const) {
    expect(getNewPasswordLengthIssue({ ...input, mode, phase: 'reset_code', newPassword: 'short' }))
      .toEqual({ minimum: 15, count: 5 });
    expect(getNewPasswordLengthIssue({ ...input, mode, phase: 'reset_code', newPassword: 'memorablephrase' }))
      .toBeNull();
  }
});

test('existing short login passwords and verification steps are not blocked', () => {
  expect(getNewPasswordLengthIssue({ ...input, mode: 'login' })).toBeNull();
  for (const phase of ['email_code', 'second_factor_code'] as const) {
    expect(getNewPasswordLengthIssue({ ...input, phase })).toBeNull();
  }
  expect(getNewPasswordLengthIssue({ ...input, mode: 'forgot_password' })).toBeNull();
});

test('counts Unicode code points and preserves spaces without trimming passwords', () => {
  expect(passwordCharacterCount('星🌟光')).toBe(3);
  expect(getNewPasswordLengthIssue({ ...input, password: '🌟'.repeat(8) })).toEqual({ minimum: 15, count: 8 });
  expect(getNewPasswordLengthIssue({ ...input, password: ' a long phrase ' })).toBeNull();
});
