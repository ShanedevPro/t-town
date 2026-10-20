import {
  buildCampusProfileRecord,
  campusProfileStagesForAffiliation,
  disciplineFactionForAcademicField,
  resolveCampusProfileStage,
  validateCampusProfileInput,
  type CampusProfileInput,
} from './campusProfile';
import { academicFields } from './entry';
import { disciplineFactions } from './config';
import { PROFILE_FIELD_MAX_CHARACTERS, PROFILE_FIELD_MAX_UTF8_BYTES } from './profileTextLimits';

const validProfile: CampusProfileInput = {
  nickname: 'Ada',
  avatar: 'f1',
  homeUniversityId: 'thu_town',
  campusId: 'thu_town',
  affiliationType: 'student',
  stage: 'undergraduate',
  schoolOrDepartment: 'School of Computer Science',
  major: '',
  academicField: 'engineering',
};

describe('campus profile validation', () => {
  test('normalizes the required campus identity fields and keeps profile details optional', () => {
    expect(
      validateCampusProfileInput({
        ...validProfile,
        nickname: '  Ada  ',
        schoolOrDepartment: '  School of Computer Science  ',
        residentialCollege: '  Xinya College  ',
        major: '  ',
      }),
    ).toMatchObject({
      nickname: 'Ada',
      schoolOrDepartment: 'School of Computer Science',
      residentialCollege: 'Xinya College',
      major: '',
      academicField: 'engineering',
    });
  });

  test('upgrades a legacy portrait id to a current preset when saved', () => {
    expect(
      validateCampusProfileInput({
        ...validProfile,
        avatar: 'f1',
        portraitId: 'avatar-12',
      }),
    ).toMatchObject({
      avatar: 'student-cream-knitwear',
    });
  });

  test('rejects unknown portrait ids', () => {
    expect(() =>
      validateCampusProfileInput({
        ...validProfile,
        portraitId: 'avatar-99',
      }),
    ).toThrow('Invalid portrait: avatar-99');
  });

  test('allows an omitted school or department', () => {
    expect(
      validateCampusProfileInput({
        ...validProfile,
        schoolOrDepartment: ' ',
      }),
    ).toMatchObject({ schoolOrDepartment: '' });
  });

  test('enforces character and UTF-8 byte limits for campus profile text fields', () => {
    expect(
      validateCampusProfileInput({
        ...validProfile,
        schoolOrDepartment: '院'.repeat(PROFILE_FIELD_MAX_CHARACTERS),
        residentialCollege: '书院'.repeat(Math.floor(PROFILE_FIELD_MAX_CHARACTERS / 2)),
        major: 'a'.repeat(PROFILE_FIELD_MAX_CHARACTERS),
      }),
    ).toMatchObject({
      schoolOrDepartment: '院'.repeat(PROFILE_FIELD_MAX_CHARACTERS),
      residentialCollege: '书院'.repeat(Math.floor(PROFILE_FIELD_MAX_CHARACTERS / 2)),
      major: 'a'.repeat(PROFILE_FIELD_MAX_CHARACTERS),
    });

    expect(() =>
      validateCampusProfileInput({
        ...validProfile,
        schoolOrDepartment: 'a'.repeat(PROFILE_FIELD_MAX_CHARACTERS + 1),
      }),
    ).toThrow(`School or department must be ${PROFILE_FIELD_MAX_CHARACTERS} characters or fewer`);
    expect(() =>
      validateCampusProfileInput({
        ...validProfile,
        residentialCollege: '😀'.repeat(Math.floor(PROFILE_FIELD_MAX_UTF8_BYTES / 4) + 1),
      }),
    ).toThrow(`Residential college must be ${PROFILE_FIELD_MAX_UTF8_BYTES} UTF-8 bytes or fewer`);
    expect(() =>
      validateCampusProfileInput({
        ...validProfile,
        major: '😀'.repeat(Math.floor(PROFILE_FIELD_MAX_UTF8_BYTES / 4) + 1),
      }),
    ).toThrow(`Major must be ${PROFILE_FIELD_MAX_UTF8_BYTES} UTF-8 bytes or fewer`);
  });

  test('rejects unknown academic fields', () => {
    expect(() =>
      validateCampusProfileInput({
        ...validProfile,
        academicField: 'sports',
      }),
    ).toThrow('Invalid academic field: sports');
  });

  test('requires a supported affiliation type from the verified email domain', () => {
    expect(() =>
      validateCampusProfileInput({
        ...validProfile,
        affiliationType: 'office_group',
      }),
    ).toThrow('Invalid affiliation type: office_group');
  });

  test('derives fixed staff and alumni stages and rejects new visitor profiles', () => {
    expect(campusProfileStagesForAffiliation('faculty_staff')).toEqual(['staff']);
    expect(campusProfileStagesForAffiliation('alumni')).toEqual(['alumni']);
    expect(resolveCampusProfileStage('faculty_staff', 'visitor')).toBe('staff');
    expect(resolveCampusProfileStage('alumni', 'visitor')).toBe('alumni');
    expect(() => resolveCampusProfileStage('student', 'visitor')).toThrow(
      'Invalid student stage: visitor',
    );
  });

  test('normalizes old hyphenated campus ids in profile input', () => {
    expect(
      validateCampusProfileInput({
        ...validProfile,
        homeUniversityId: 'thu',
        campusId: 'thu-town',
      }),
    ).toMatchObject({
      homeUniversityId: 'thu_town',
      campusId: 'thu_town',
    });
  });

  test('builds a one-profile-per-user record owned by token identifier', () => {
    expect(
      buildCampusProfileRecord({
        tokenIdentifier: 'user_123',
        verifiedEmail: 'ada@mails.tsinghua.edu.cn',
        input: validProfile,
        now: 123,
      }),
    ).toMatchObject({
      tokenIdentifier: 'user_123',
      verifiedEmail: 'ada@mails.tsinghua.edu.cn',
      verifiedEmailDomain: 'mails.tsinghua.edu.cn',
      homeUniversityId: 'thu_town',
      campusId: 'thu_town',
      createdAt: 123,
      updatedAt: 123,
    });
  });

  test('maps every academic field to a valid gameplay discipline faction', () => {
    const validFactionIds = new Set(disciplineFactions.map((faction) => faction.id));

    for (const field of academicFields) {
      expect(validFactionIds.has(disciplineFactionForAcademicField(field.id))).toBe(true);
    }
    expect(disciplineFactionForAcademicField('engineering')).toBe('engineering_information');
  });
});
