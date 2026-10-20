import {
  emailAfterUniversityChange,
  getRegistrationEmailDomains,
  matchingRegistrationDomain,
  registrationEmailDomains,
  registrationEmailFromInput,
} from './registrationEmailDomains';
import { registrationUniversities } from './registrationUniversities';

test('every listed university has an explicit domain configuration or an intentional gap', () => {
  expect(Object.keys(registrationEmailDomains).sort()).toEqual(
    registrationUniversities.map((s) => s.id).sort(),
  );
  expect(getRegistrationEmailDomains('')).toEqual([]);
  expect(getRegistrationEmailDomains('ccmusic')).toEqual([]);
  expect(getRegistrationEmailDomains('thu_town')).toEqual([
    'mails.tsinghua.edu.cn',
    'mail.tsinghua.edu.cn',
  ]);
});

test('full address paste selects exact suffixes without treating server hosts as email domains', () => {
  expect(matchingRegistrationDomain('thu_town', ' Student@MAIL.TSINGHUA.EDU.CN ')).toBe(
    'mail.tsinghua.edu.cn',
  );
  expect(matchingRegistrationDomain('thu_town', 'name@stu.pku.edu.cn')).toBeUndefined();
  expect(matchingRegistrationDomain('ruc', 'name@mail.ruc.edu.cn')).toBeUndefined();
  expect(
    matchingRegistrationDomain('thu_town', 'name@mails.tsinghua.edu.cn.evil.test'),
  ).toBeUndefined();
  expect(matchingRegistrationDomain('thu_town', 'name@@mails.tsinghua.edu.cn')).toBeUndefined();
});

test('changing university keeps username and explicitly resets its suffix', () => {
  expect(emailAfterUniversityChange('Student@stu.pku.edu.cn', 'thu_town')).toBe(
    'Student@mails.tsinghua.edu.cn',
  );
  expect(emailAfterUniversityChange('Student@mail.tsinghua.edu.cn', 'thu_town')).toBe(
    'Student@mail.tsinghua.edu.cn',
  );
  expect(emailAfterUniversityChange('', 'thu_town')).toBe('');
  expect(emailAfterUniversityChange('Student@unknown.edu.cn', 'ccmusic')).toBe(
    'Student@unknown.edu.cn',
  );
});

test('input assembly preserves mismatched full addresses instead of silently changing the recipient', () => {
  expect(registrationEmailFromInput('student', 'thu_town', 'mails.tsinghua.edu.cn')).toBe(
    'student@mails.tsinghua.edu.cn',
  );
  expect(registrationEmailFromInput('', 'thu_town', 'mails.tsinghua.edu.cn')).toBe('');
  expect(
    registrationEmailFromInput('student@stu.pku.edu.cn', 'thu_town', 'mails.tsinghua.edu.cn'),
  ).toBe('student@stu.pku.edu.cn');
  expect(registrationEmailFromInput('student@ccmusic.edu.cn', 'ccmusic', '')).toBe(
    'student@ccmusic.edu.cn',
  );
});
