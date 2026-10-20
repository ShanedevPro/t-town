import { matchesRegistrationEligibility } from './registrationGate';
import { INVITED_GUEST_AFFILIATION_ID, invitedGuestLabel } from '../../../shared/schoolRegistry';

test('an invited email skips school selection only after the server confirms exact guest eligibility', () => {
  const guest = { eligible: true, homeUniversityId: INVITED_GUEST_AFFILIATION_ID };
  expect(matchesRegistrationEligibility('guest@example.test', '', true, guest)).toBe(true);
  expect(matchesRegistrationEligibility('invalid', '', true, guest)).toBe(false);
  expect(matchesRegistrationEligibility('guest@example.test', '', true, { ...guest, eligible: false })).toBe(false);
  expect(matchesRegistrationEligibility('guest@example.test', 'thu_town', false, guest)).toBe(false);
  expect(matchesRegistrationEligibility('a@stu.pku.edu.cn', '', true, { eligible: true, homeUniversityId: 'pku_town' })).toBe(false);
});
test('school selection must agree with the server even when client registry data is stale', () => {
  const result = { eligible: true, homeUniversityId: 'pku_town' };
  expect(matchesRegistrationEligibility('a@stu.pku.edu.cn', 'pku_town', false, result)).toBe(true);
  expect(matchesRegistrationEligibility('a@stu.pku.edu.cn', 'thu_town', false, result)).toBe(false);
  expect(matchesRegistrationEligibility('a@stu.pku.edu.cn', '', false, result)).toBe(false);
  expect(invitedGuestLabel('zh-CN')).toBe('受邀访客');
  expect(invitedGuestLabel('en')).toBe('Invited guest');
});
