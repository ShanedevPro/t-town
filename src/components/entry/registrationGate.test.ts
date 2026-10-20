import { reviewedRegistryFixture as registry } from '../../../shared/schoolRegistry.fixture';
import { resolveRegistrationEmailGate, validateRegistrationUniversity } from './registrationGate';

describe('registry-backed registration feedback', () => {
  test.each([
    'ada@mails.tsinghua.edu.cn',
    'teacher@mail.tsinghua.edu.cn',
    'alum@tsinghua.org.cn',
    'student@stu.pku.edu.cn',
    'teacher@pku.edu.cn',
    'alum@alumni.pku.edu.cn',
    'student@mails.ucas.ac.cn',
    'member@ruc.edu.cn',
    'member@bupt.edu.cn',
  ])('accepts an approved exact mapping: %s', (email) => {
    expect(resolveRegistrationEmailGate(email, false, registry)).toMatchObject({
      accepted: true,
      email,
    });
  });
  test.each([
    'old@pku.org.cn',
    'person@gmail.com',
    'student@example.edu',
    'alum@mail.tsinghua.org.cn',
    'student@mails.ucas.edu.cn',
    'student@stu.pku.edu.cn.evil.test',
  ])('blocks missing or pending mappings: %s', (email) => {
    expect(resolveRegistrationEmailGate(email, false, registry)).toMatchObject({
      accepted: false,
      reason: 'unsupported_email',
    });
  });
  test.each([
    '',
    'not-an-email',
    'a@@example.com',
    '.a@mails.tsinghua.edu.cn',
    'a..b@mails.tsinghua.edu.cn',
    'a b@example.com',
    'a@example',
    'a@example.com;other@example.com',
  ])('blocks malformed addresses: %s', (email) => {
    expect(resolveRegistrationEmailGate(email, false, registry)).toMatchObject({
      accepted: false,
      reason: 'invalid_email',
    });
  });
  test('fails closed when the registry is unavailable', () => {
    expect(resolveRegistrationEmailGate('a@mails.tsinghua.edu.cn')).toMatchObject({
      accepted: false,
    });
  });
  test('school selection must match the approved mapping', () => {
    expect(validateRegistrationUniversity('', 'a@stu.pku.edu.cn', registry)).toBe('required');
    expect(
      validateRegistrationUniversity('pku_town', 'a@stu.pku.edu.cn', registry),
    ).toBeUndefined();
    expect(validateRegistrationUniversity('thu_town', 'a@stu.pku.edu.cn', registry)).toBe(
      'mismatch',
    );
    expect(validateRegistrationUniversity('ucas', 'a@mails.ucas.ac.cn', registry)).toBeUndefined();
  });
});
