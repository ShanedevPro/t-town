import { PKU_UNIVERSITY_ID, THU_UNIVERSITY_ID } from '../../convex/campus/config';
import { academicFields } from '../../convex/campus/entry';
import {
  campusDepartmentSources,
  filterCampusDepartmentOptions,
  findCampusDepartmentOptionByDisplayName,
  getCampusAcademicDepartmentOptions,
  getCampusDepartmentChildOptions,
  getCampusDepartmentDisplayName,
  getCampusDepartmentOptions,
  getCampusDepartmentRootOption,
  getCampusDepartmentRootOptions,
  getCampusDepartmentShortDisplayName,
  getCampusResidentialCollegeOptions,
  normalizeCampusDepartmentSearchValue,
} from './campusDepartments';

describe('campus department directory', () => {
  const tsinghuaOptions = getCampusDepartmentOptions(THU_UNIVERSITY_ID);

  test('contains the reviewed Tsinghua picker catalog and safely rejects other campuses', () => {
    expect(tsinghuaOptions).toHaveLength(117);
    expect(getCampusDepartmentOptions(PKU_UNIVERSITY_ID)).toEqual([]);
    expect(getCampusDepartmentOptions('unknown')).toEqual([]);
    expect(getCampusDepartmentOptions(null)).toEqual([]);
  });

  test('records the official Chinese and English source pages', () => {
    expect(campusDepartmentSources[THU_UNIVERSITY_ID]).toEqual({
      reviewedAt: '2026-08-31',
      zhUrl: 'https://www.tsinghua.edu.cn/yxsz.htm',
      enUrl: 'https://www.tsinghua.edu.cn/en/Schools___Departments.htm',
      note: expect.stringContaining('Excludes laboratories'),
    });
  });

  test('keeps ids and localized display names unique and complete', () => {
    const ids = tsinghuaOptions.map((option) => option.id);
    const chineseNames = tsinghuaOptions.map((option) => option.zhName);
    const englishNames = tsinghuaOptions.map((option) => option.enName);

    expect(new Set(ids).size).toBe(ids.length);
    expect(new Set(chineseNames).size).toBe(chineseNames.length);
    expect(new Set(englishNames).size).toBe(englishNames.length);
    expect(ids.every((id) => /^thu-[a-z0-9-]+$/.test(id))).toBe(true);
    expect(chineseNames.every((name) => name.trim().length > 0)).toBe(true);
    expect(englishNames.every((name) => name.trim().length > 0)).toBe(true);
  });

  test('uses only supported academic-field suggestions', () => {
    const academicFieldIds = new Set(academicFields.map((field) => field.id));
    expect(
      tsinghuaOptions.every(
        (option) =>
          !option.suggestedAcademicField || academicFieldIds.has(option.suggestedAcademicField),
      ),
    ).toBe(true);
  });

  test('does not place laboratories and non-profile centers in the primary catalog', () => {
    const chineseNames = tsinghuaOptions.map((option) => option.zhName);
    expect(chineseNames).not.toContain('低碳能源实验室');
    expect(chineseNames).not.toContain('未来实验室');
    expect(chineseNames).not.toContain('基础工业训练中心');
    expect(chineseNames).not.toContain('信息国家研究中心');
    expect(chineseNames).not.toContain('数学科学中心');
    expect(chineseNames).not.toContain('艺术教育中心');
    expect(chineseNames).not.toContain('语言教学中心');
    expect(chineseNames).not.toContain('数学基础教学中心');
    expect(chineseNames).not.toContain('出土文献研究与保护中心');
  });

  test('keeps parent context for nested departments', () => {
    expect(tsinghuaOptions).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          zhName: '信息科学技术学院 · 计算机科学与技术系',
          enName:
            'School of Information Science and Technology · Department of Computer Science and Technology',
        }),
        expect.objectContaining({
          zhName: '医学院 · 生物医学工程学院',
          enName: 'Tsinghua Medicine · School of Biomedical Engineering',
        }),
      ]),
    );
  });

  test('separates residential colleges and exposes academic units as a browsable hierarchy', () => {
    const academicOptions = getCampusAcademicDepartmentOptions(tsinghuaOptions);
    const residentialCollegeOptions = getCampusResidentialCollegeOptions(tsinghuaOptions);
    const rootOptions = getCampusDepartmentRootOptions(tsinghuaOptions);
    const computerScience = tsinghuaOptions.find(
      (option) =>
        option.id ===
        'thu-school-of-information-science-and-technology-department-of-computer-science-and-technology',
    );

    expect(academicOptions).toHaveLength(102);
    expect(residentialCollegeOptions).toHaveLength(15);
    expect(residentialCollegeOptions).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: 'thu-xinya-college', category: 'residential_college' }),
        expect.objectContaining({ id: 'thu-shuimu-college', category: 'residential_college' }),
      ]),
    );
    expect(rootOptions.every((option) => option.parentId === undefined)).toBe(true);
    expect(computerScience?.parentId).toBe(
      'thu-school-of-information-science-and-technology',
    );
    expect(
      getCampusDepartmentChildOptions(
        tsinghuaOptions,
        'thu-school-of-information-science-and-technology',
      ),
    ).toContain(computerScience);
    expect(getCampusDepartmentRootOption(tsinghuaOptions, computerScience!).id).toBe(
      'thu-school-of-information-science-and-technology',
    );
    expect(getCampusDepartmentShortDisplayName(computerScience!, 'zh')).toBe(
      '计算机科学与技术系',
    );
    expect(
      academicOptions.every(
        (option) =>
          !option.parentId || academicOptions.some((parent) => parent.id === option.parentId),
      ),
    ).toBe(true);
  });

  test('matches Chinese, English, common aliases, case, and full-width text', () => {
    expect(filterCampusDepartmentOptions(tsinghuaOptions, '计算机系')).toEqual([
      expect.objectContaining({
        id: 'thu-school-of-information-science-and-technology-department-of-computer-science-and-technology',
      }),
    ]);
    expect(filterCampusDepartmentOptions(tsinghuaOptions, 'computer science')).toEqual([
      expect.objectContaining({
        id: 'thu-school-of-information-science-and-technology-department-of-computer-science-and-technology',
      }),
    ]);
    expect(filterCampusDepartmentOptions(tsinghuaOptions, 'cs')).toEqual([
      expect.objectContaining({
        id: 'thu-school-of-information-science-and-technology-department-of-computer-science-and-technology',
      }),
    ]);
    expect(filterCampusDepartmentOptions(tsinghuaOptions, 'ＰＢＣＳＦ')).toEqual([
      expect.objectContaining({ id: 'thu-pbc-school-of-finance' }),
    ]);
    expect(filterCampusDepartmentOptions(tsinghuaOptions, 'iiis')).toEqual([
      expect.objectContaining({ id: 'thu-institute-for-interdisciplinary-information-sciences' }),
    ]);
  });

  test('shows the complete blank list and applies an explicit limit without changing order', () => {
    expect(filterCampusDepartmentOptions(tsinghuaOptions, '')).toEqual(tsinghuaOptions);
    expect(filterCampusDepartmentOptions(tsinghuaOptions, '', 8)).toEqual(
      tsinghuaOptions.slice(0, 8),
    );
    expect(filterCampusDepartmentOptions(tsinghuaOptions, '', 0)).toEqual([]);
    expect(filterCampusDepartmentOptions(tsinghuaOptions, '学院', 3)).toHaveLength(3);
  });

  test('suggests only reliable fields for representative units', () => {
    const byId = new Map(tsinghuaOptions.map((option) => [option.id, option]));

    expect(byId.get('thu-school-of-architecture')?.suggestedAcademicField).toBe('engineering');
    expect(
      byId.get('thu-department-of-psychological-and-cognitive-sciences')?.suggestedAcademicField,
    ).toBe('education');
    expect(byId.get('thu-medicine-school-of-biomedical-engineering')?.suggestedAcademicField).toBe(
      'engineering',
    );
    expect(byId.get('thu-academy-of-arts-and-design')?.suggestedAcademicField).toBe('arts');
    expect(
      byId.get('thu-school-of-materials-science-and-engineering')?.suggestedAcademicField,
    ).toBe(undefined);
    expect(byId.get('thu-school-of-economics-and-management')?.suggestedAcademicField).toBe(
      undefined,
    );
  });

  test('returns the requested locale while preserving stored text behavior for callers', () => {
    const architecture = tsinghuaOptions.find(
      (option) => option.id === 'thu-school-of-architecture',
    );
    expect(architecture).toBeDefined();
    expect(getCampusDepartmentDisplayName(architecture!, 'zh')).toBe('建筑学院');
    expect(getCampusDepartmentDisplayName(architecture!, 'en')).toBe('School of Architecture');
  });

  test('recognizes exact localized display names without treating aliases as confirmed selections', () => {
    expect(findCampusDepartmentOptionByDisplayName(tsinghuaOptions, ' 建筑学院 ')?.id).toBe(
      'thu-school-of-architecture',
    );
    expect(
      findCampusDepartmentOptionByDisplayName(tsinghuaOptions, 'School-of-Architecture')?.id,
    ).toBe('thu-school-of-architecture');
    expect(findCampusDepartmentOptionByDisplayName(tsinghuaOptions, '建院')).toBeUndefined();
  });

  test('normalizes punctuation, spacing, width, and case for matching', () => {
    expect(normalizeCampusDepartmentSearchValue('  ＰＢＣ　School-of-Finance  ')).toBe(
      'pbc school of finance',
    );
  });
});
