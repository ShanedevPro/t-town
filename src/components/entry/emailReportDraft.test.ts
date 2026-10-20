import { reviewedRegistryFixture as registry } from '../../../shared/schoolRegistry.fixture';
import { shouldOfferRegistrationEmailReport } from './emailReportDraft';
test.each(['', 'not-an-email', 'a@@school.edu.cn', 'a b@school.edu.cn', '.a@school.edu.cn'])(
  'does not report malformed input: %s',
  (email) => expect(shouldOfferRegistrationEmailReport(email, 'thu_town', registry)).toBe(false),
);
test('reports pending, unknown, or conflicting-school mappings', () => {
  expect(shouldOfferRegistrationEmailReport('student@mails.ucas.ac.cn', 'ucas', registry)).toBe(
    false,
  );
  expect(shouldOfferRegistrationEmailReport('student@stu.pku.edu.cn', 'pku_town', registry)).toBe(
    false,
  );
  expect(shouldOfferRegistrationEmailReport('student@pku.org.cn', 'pku_town', registry)).toBe(true);
  expect(shouldOfferRegistrationEmailReport('student@unknown.edu.cn', 'thu_town', registry)).toBe(
    true,
  );
  expect(
    shouldOfferRegistrationEmailReport('student@mails.tsinghua.edu.cn', 'buaa', registry),
  ).toBe(true);
});
