import { characters } from './characters';
import {
  buildGovernanceNpcDescriptions,
  defaultIssueCategoryByNpcRole,
  defaultUniversityNpcProfile,
  governanceNpcArchetypeTemplates,
  governanceNpcDescriptions,
  governanceNpcRoles,
  specialistRolesByIssueCategory,
} from './governanceNpcs';

describe('governance NPC descriptions', () => {
  test('defines exactly one NPC for each governance role', () => {
    expect(governanceNpcDescriptions).toHaveLength(9);
    expect(governanceNpcDescriptions.map((description) => description.role)).toEqual(
      governanceNpcRoles,
    );
    expect(governanceNpcArchetypeTemplates.map((template) => template.role)).toEqual(
      governanceNpcRoles,
    );
  });

  test('defines complete reusable archetype templates', () => {
    const expectedTemplateFields = [
      'role',
      'governanceDimension',
      'responsibilities',
      'boundaries',
      'issueCategories',
      'relatedMetrics',
      'speakingStyle',
      'councilBehavior',
      'typicalQuestion',
    ];

    for (const template of governanceNpcArchetypeTemplates) {
      for (const field of expectedTemplateFields) {
        expect(Object.prototype.hasOwnProperty.call(template, field)).toBe(true);
      }
      expect(template.responsibilities.length).toBeGreaterThan(0);
      expect(template.boundaries.length).toBeGreaterThan(0);
      expect(template.issueCategories.length).toBeGreaterThan(0);
      expect(template.relatedMetrics.length).toBeGreaterThan(0);
      expect(template.speakingStyle).toBeTruthy();
      expect(template.councilBehavior).toBeTruthy();
      expect(template.typicalQuestion).toBeTruthy();
    }
  });

  test('uses unique names and roles', () => {
    const names = governanceNpcDescriptions.map((description) => description.name);
    const roles = governanceNpcDescriptions.map((description) => description.role);

    expect(names).toHaveLength(new Set(names).size);
    expect(roles).toHaveLength(new Set(roles).size);
  });

  test('reuses existing character sprites', () => {
    const spriteNames = new Set(characters.map((character) => character.name));

    for (const description of governanceNpcDescriptions) {
      expect(spriteNames.has(description.character)).toBe(true);
    }
  });

  test('prompts include role, governance dimension, responsibilities, and boundaries', () => {
    for (const description of governanceNpcDescriptions) {
      expect(description.identity).toContain(description.name);
      expect(description.identity).toContain(description.role);
      expect(description.identity).toContain('You represent');
      expect(description.identity).toContain('You can advise on');
      expect(description.identity).toContain('You must not decide or speak for');
      expect(description.identity).toContain('When speaking to a player');
      expect(description.identity).toContain('When speaking in the daily council');
      expect(description.plan).toContain(description.role);
    }
  });

  test('generated president prompt includes persona context only for the president', () => {
    const generated = buildGovernanceNpcDescriptions(defaultUniversityNpcProfile);
    const president = generated.find((description) => description.role === 'President');
    const nonPresident = generated.find(
      (description) => description.role === 'Finance & Operations Officer',
    );

    expect(president?.identity).toContain('President persona');
    expect(president?.identity).toContain('balanced_university_steward');
    expect(nonPresident?.identity).not.toContain('President persona');
  });

  test('public descriptions do not expose internal prompt instructions', () => {
    for (const description of governanceNpcDescriptions) {
      expect(description.description).toContain(description.name);
      expect(description.description).toContain(description.role);
      expect(description.description).not.toContain('You are');
      expect(description.description).not.toContain('You represent');
      expect(description.description).not.toContain('You must not');
      expect(description.description).not.toContain('When speaking');
      expect(description.description).not.toContain('usually ask');
    }
  });

  test('exports shared role and council category mappings', () => {
    expect(defaultIssueCategoryByNpcRole['President']).toBe('general');
    expect(defaultIssueCategoryByNpcRole['Student Development & Campus Life Officer']).toBe(
      'student_life',
    );
    expect(specialistRolesByIssueCategory.student_life).toEqual([
      'Student Development & Campus Life Officer',
      'Talent Cultivation Officer',
    ]);
    expect(specialistRolesByIssueCategory.external).toEqual([
      'External Cooperation Officer',
      'Finance & Operations Officer',
    ]);
  });
});
