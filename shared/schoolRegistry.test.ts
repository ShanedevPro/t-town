import { approvedDomainForEmail, exactEmailDomain } from './schoolRegistry';
import { reviewedRegistryFixture as registry } from './schoolRegistry.fixture';
test('exact mappings support .ac.cn without rewriting prefixes', () => {
  expect(exactEmailDomain(' Member@Mails.Ucas.Ac.Cn ')).toBe('mails.ucas.ac.cn');
  expect(approvedDomainForEmail('member@mails.ucas.ac.cn', registry)?.schoolId).toBe('ucas');
  expect(approvedDomainForEmail('member@ucas.ac.cn', registry)).toBeNull();
  expect(approvedDomainForEmail('member@mails.ucas.edu.cn', registry)).toBeNull();
});
test('duplicate mappings, disabled schools, and absent registries fail closed', () => {
  const row = registry.domains[0];
  const email = `member@${row.domain}`;
  expect(approvedDomainForEmail(email)).toBeNull();
  expect(approvedDomainForEmail(email, { ...registry, domains: [row, row] })).toBeNull();
  expect(
    approvedDomainForEmail(email, {
      ...registry,
      schools: registry.schools.map((s) => ({ ...s, registrationEnabled: false })),
    }),
  ).toBeNull();
});
test.each([
  'a@stu.pku.edu.cn.evil.test',
  'a@stu.pku.edu.cnx',
  'a@stū.pku.edu.cn',
  'a@-pku.edu.cn',
  'a@pku..edu.cn',
  'a@pku.edu.cn.',
  'a..b@stu.pku.edu.cn',
  'a@@stu.pku.edu.cn',
  `${'x'.repeat(65)}@stu.pku.edu.cn`,
])('never admits lookalike or malformed domains: %s', (email) => {
  expect(approvedDomainForEmail(email, registry)).toBeNull();
});
