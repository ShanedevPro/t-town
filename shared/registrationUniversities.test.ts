import {
  filterRegistrationUniversities,
  registrationUniversities,
  getRegistrationUniversity,
} from './registrationUniversities';

test('all 35 preset universities have unique identities', () => {
  expect(registrationUniversities).toHaveLength(35);
  expect(new Set(registrationUniversities.map((school) => school.id)).size).toBe(35);
  expect(getRegistrationUniversity('a made-up university')).toBeUndefined();
});

test.each(['北航', 'beihang', ' BUAA '])(
  'search supports Chinese and English aliases: %s',
  (query) => {
    expect(filterRegistrationUniversities(query).map((school) => school.id)).toContain('buaa');
  },
);

test('full names and empty or unknown searches work without creating a new option', () => {
  expect(filterRegistrationUniversities('中国矿业大学（北京）').map((school) => school.id)).toEqual(
    ['cumtb'],
  );
  expect(filterRegistrationUniversities('')).toHaveLength(35);
  expect(filterRegistrationUniversities('an imaginary academy')).toEqual([]);
});
