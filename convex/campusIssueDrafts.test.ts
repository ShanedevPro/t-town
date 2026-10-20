import { readFileSync } from 'fs';
import { buildIssueDraftPrompt } from './campusIssueDrafts';

const source = readFileSync(new URL('./campusIssueDrafts.ts', import.meta.url), 'utf8');

describe('campus issue draft LLM prompt', () => {
  test('asks the model to draft public issues in the selected language', () => {
    const prompt = buildIssueDraftPrompt({
      townName: 'T-Town',
      sponsorName: 'Amara Ulrich',
      sponsorRole: 'Student Development & Campus Life Officer',
      sponsorIdentity: 'You can advise on student wellbeing.',
      conversationText: 'Student: 我压力很大。',
      language: 'zh',
    });

    expect(prompt).toContain('Respond in natural, idiomatic Simplified Chinese.');
    expect(prompt).toContain('Return JSON only');
    expect(prompt).toContain(
      '["student_life", "academic", "operations", "research", "external", "general"]',
    );
    expect(prompt).toContain('Check the title and description character limits');
    expect(prompt).not.toContain('"language"');
  });

  test('derives all issue metadata from the owned completed private session', () => {
    expect(source).toContain('loadCompletedIssueDraftSource');
    expect(source).toContain('source.npcName');
    expect(source).toContain('source.npcRole');
    expect(source).toContain('source.sessionId');
    expect(source).not.toContain('fallbackText');
    expect(source).not.toContain('sponsorNpcName: v.string()');
  });

  test('charges every provider attempt without refunding failed draft generation', () => {
    expect(source).toContain('beforeRequestAttempt');
    expect(source).toContain('reserveCampusQuotaMutation');
    expect(source).not.toContain('releaseCampusQuotaMutation');
    expect(source).toContain("toSafeCampusAiFailure(error, 'issue_draft')");
    expect(source).not.toContain('console.warn');
    expect(source).not.toContain('redactLogs');
  });
});
