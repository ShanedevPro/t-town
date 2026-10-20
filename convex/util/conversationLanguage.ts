import { v } from 'convex/values';

export const conversationLanguage = v.union(v.literal('en'), v.literal('zh'));
export type ConversationLanguage = 'en' | 'zh';

export function isConversationLanguage(value: unknown): value is ConversationLanguage {
  return value === 'en' || value === 'zh';
}

export function normalizeConversationLanguage(language?: string | null): ConversationLanguage {
  return isConversationLanguage(language) ? language : 'en';
}

function conversationLanguageName(language?: string | null) {
  return normalizeConversationLanguage(language) === 'zh' ? 'Simplified Chinese' : 'English';
}

export function naturalLanguageInstruction(language?: string | null) {
  return `Respond in natural, idiomatic ${conversationLanguageName(language)}.`;
}

export function conversationLanguageInstruction(language?: string | null) {
  return [
    naturalLanguageInstruction(language),
    'If the user clearly switches to another language, reply in that language.',
  ].join('\n');
}
