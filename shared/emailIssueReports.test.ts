import { normalizeEmailIssueInput } from './emailIssueReports';

const valid = {
  universityId: 'thu_town',
  domain: 'missing.tsinghua.edu.cn',
  note: '',
  locale: 'zh',
  requestId: 'b1bb14a1-9abc-4123-9abc-012345678901',
};
test('accepts incomplete catalogue domains without accepting mailbox addresses', () => {
  expect(
    normalizeEmailIssueInput({
      ...valid,
      domain: '  MAILS.UCAS.AC.CN ',
      note: '  Student email  ',
    }),
  ).toMatchObject({ domain: 'mails.ucas.ac.cn', note: 'Student email' });
  expect(normalizeEmailIssueInput({ ...valid, universityId: '' }).universityId).toBe('');
});
test.each([
  { domain: 'student@mails.tsinghua.edu.cn' },
  { domain: 'localhost' },
  { domain: '-bad.edu.cn' },
  { domain: 'good..edu.cn' },
  { domain: 'abc/edu.cn' },
  { domain: 'abc.edu.cn\nmalicious' },
  { universityId: 'fake_school' },
  { locale: 'fr' },
  { requestId: 'not-a-uuid' },
  { note: 'x'.repeat(1001) },
])('rejects invalid input %s', (invalid) => {
  expect(() => normalizeEmailIssueInput({ ...valid, ...invalid })).toThrow('invalid_report');
});
test('discards extra fields, including full email and credentials', () => {
  expect(
    normalizeEmailIssueInput({
      ...valid,
      email: 'private@example.com',
      password: 'secret',
      code: '123456',
    }),
  ).toEqual(valid);
});
