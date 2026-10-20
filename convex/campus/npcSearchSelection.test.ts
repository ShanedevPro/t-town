import { selectSearchRequirementCandidate } from './npcSearchGrounding';

const reader =
  'External researchers with an urgent materials need must present their unit letter and personal ID.';
const visit =
  'Organized groups must contact the office in advance and obtain library approval before visiting.';
const alumni =
  'Alumni may enter with proof of alumni status and a valid personal identity document.';
const rules =
  'Temporary-card holders must learn and commit to follow the library rules before entry.';
const pages = [
  { url: 'https://public.example/rules', text: [reader, rules, visit, alumni].join(' ') },
];
const requirement = (quote: string) => ({ pageId: 'page-1', quote });
const candidate = (scope: string, quote: string, additional: string[] = []) => ({
  scope,
  permissionRoute: true,
  anchor: requirement(quote),
  requirements: [quote, ...additional].map(requirement),
});

test('three service families yield one complete selected family without alternative requirements', () => {
  const result = selectSearchRequirementCandidate(
    JSON.stringify({
      candidates: [
        candidate('Urgent external researchers', reader, [rules]),
        candidate('Organized groups', visit),
        candidate('Alumni', alumni),
      ],
    }),
    pages,
  );
  expect(result.requirements.map((r) => r.quote)).toEqual([reader, rules]);
  expect(result.requirements.map((r) => r.requirementId)).toEqual([
    'requirement-1',
    'requirement-2',
  ]);
  expect(result.anchor).toEqual(requirement(reader));
  expect(JSON.stringify(result)).not.toContain(visit);
  expect(JSON.stringify(result)).not.toContain(alumni);
  expect(Object.isFrozen(result)).toBe(true);
});
test('selection follows planner relevance order without a service keyword preference', () => {
  const result = selectSearchRequirementCandidate(
    JSON.stringify({ candidates: [candidate('Alumni', alumni), candidate('Researcher', reader)] }),
    pages,
  );
  expect(result.requirements.map((r) => r.quote)).toEqual([alumni]);
});
test.each([
  { candidates: [] },
  { candidates: [candidate('Reader', reader)], answer: 'untrusted answer' },
  { candidates: Array.from({ length: 4 }, () => candidate('Reader', reader)) },
  {
    candidates: [
      {
        ...candidate('Reader', reader),
        anchor: requirement('Invented unconditional admission for anybody.'),
      },
    ],
  },
  { candidates: [{ ...candidate('Reader', reader), requirements: [requirement(rules)] }] },
  { candidates: [{ ...candidate('Reader', reader), anchor: { pageId: 'page-2', quote: reader } }] },
])('invalid selection cannot waive source/anchor bounds: %j', (raw) => {
  expect(() => selectSearchRequirementCandidate(JSON.stringify(raw), pages)).toThrow();
});
