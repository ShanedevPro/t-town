import {
  conversationLanguageInstruction,
  naturalLanguageInstruction,
  normalizeConversationLanguage,
} from './conversationLanguage';

describe('conversation language prompt helpers', () => {
  test('builds the Simplified Chinese instruction for zh conversations', () => {
    expect(conversationLanguageInstruction('zh')).toBe(
      [
        'Respond in natural, idiomatic Simplified Chinese.',
        'If the user clearly switches to another language, reply in that language.',
      ].join('\n'),
    );
  });

  test('builds the English instruction for en conversations', () => {
    expect(conversationLanguageInstruction('en')).toBe(
      [
        'Respond in natural, idiomatic English.',
        'If the user clearly switches to another language, reply in that language.',
      ].join('\n'),
    );
  });

  test('defaults missing or unsupported language values to English', () => {
    expect(normalizeConversationLanguage()).toBe('en');
    expect(normalizeConversationLanguage('fr')).toBe('en');
    expect(conversationLanguageInstruction()).toContain('natural, idiomatic English');
  });

  test('builds a concise natural-language instruction for public artifacts', () => {
    expect(naturalLanguageInstruction('zh')).toBe(
      'Respond in natural, idiomatic Simplified Chinese.',
    );
    expect(naturalLanguageInstruction('en')).toBe('Respond in natural, idiomatic English.');
    expect(naturalLanguageInstruction()).toBe('Respond in natural, idiomatic English.');
  });
});
