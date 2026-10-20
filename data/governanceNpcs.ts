export {
  buildGovernanceNpcDescriptions,
  defaultIssueCategoryByNpcRole,
  defaultPresidentPersonaCandidate,
  defaultUniversityNpcProfile,
  governanceIssueCategories,
  governanceMetricReferences,
  governanceNpcArchetypeTemplates,
  governanceNpcRoles,
  specialistRolesByIssueCategory,
} from './governanceNpcTemplates';

export type {
  GovernanceIssueCategory,
  GovernanceMetricReference,
  GovernanceNpcArchetypeTemplate,
  GovernanceNpcDescription,
  GovernanceNpcRole,
  PresidentPersonaCandidate,
  UniversityNpcProfile,
} from './governanceNpcTemplates';

import {
  buildGovernanceNpcDescriptions,
  defaultUniversityNpcProfile,
} from './governanceNpcTemplates';

export const governanceNpcDescriptions =
  buildGovernanceNpcDescriptions(defaultUniversityNpcProfile);
