import { readFileSync } from 'fs';
import { buildConversationSystemPrompt } from './conversationPrompt';

const conversationSource = readFileSync(new URL('./conversation.ts', import.meta.url), 'utf8');
const promptBuilderSource = readFileSync(new URL('./conversationPrompt.ts', import.meta.url), 'utf8');

describe('agent conversation language prompt', () => {
  test('all NPC conversation prompt paths include the preferred language instruction', () => {
    expect(conversationSource).toContain(
      "import { conversationLanguageInstruction } from '../util/conversationLanguage';",
    );

    expect(
      conversationSource.match(/conversationLanguageInstruction\(conversation\.preferredLanguage\)/g)
      ?.length,
    ).toBe(3);
  });

  test('continue prompt gives a concise completion instruction', () => {
    expect(conversationSource).toContain('If the conversation is complete, end politely.');
  });

  test('continue generation can return an endConversation decision', () => {
    expect(conversationSource).toContain('endConversation');
    expect(conversationSource).toContain("response_format: { type: 'json_object' }");
  });

  test('all NPC conversation prompt paths use the shared prompt builder', () => {
    expect(promptBuilderSource).toContain('export function buildConversationSystemPrompt');
    expect(conversationSource).toContain("import { buildConversationSystemPrompt } from './conversationPrompt';");
    expect(conversationSource.match(/buildConversationSystemPrompt\(/g)?.length).toBe(3);
  });

  test('shared prompt builder removes duplicate language and role lines', () => {
    const prompt = buildConversationSystemPrompt({
      identity: 'You are Avery.',
      languageInstruction: 'Respond in natural, idiomatic English.',
      roleContext: ['Role: President', 'Role: President'],
      memoryContext: ['Respond in natural, idiomatic English.'],
      taskContext: ['Reply briefly.'],
    });

    expect(prompt.split('Respond in natural, idiomatic English.').length - 1).toBe(1);
    expect(prompt.match(/Role: President/g)?.length).toBe(1);
  });
});
