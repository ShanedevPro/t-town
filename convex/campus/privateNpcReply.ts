import { parseNpcEmotion, type NpcEmotion } from '../../shared/residentEmotion';
import { parseLlmJsonObject } from '../util/llmJson';
import { stickerMeaning, validateChatSticker, type ChatStickerId } from '../../data/chatStickers';
import { parseCampusLookupDecision, type CampusLookupRequest } from './npcCampusContext';

export type PrivateNpcChatTurn = {
  text: string;
  endConversation: boolean;
  stickerId?: ChatStickerId;
  emotion?: NpcEmotion;
};

export type PrivateNpcDecision =
  | { kind: 'reply'; turn: PrivateNpcChatTurn }
  | { kind: 'draft'; sourceMessageIds: string[]; reply: string }
  | { kind: 'campus'; request: CampusLookupRequest }
  | { kind: 'search'; query: string };

export function parsePrivateNpcDecision(
  content: string,
  allowSearch: boolean,
  allowDraft = false,
  allowCampus = false,
): PrivateNpcDecision {
  let parsed: Record<string, unknown> | null;
  try {
    parsed = parseLlmJsonObject(content) as Record<string, unknown> | null;
  } catch {
    throw new Error('NPC returned invalid JSON.');
  }
  const campus = parseCampusLookupDecision(parsed, allowCampus);
  if (campus) return { kind: 'campus', request: campus };
  if (parsed && typeof parsed === 'object' && 'draftIssue' in parsed) {
    const draft = parsed.draftIssue as { sourceMessageIds?: unknown } | null;
    const ids = draft?.sourceMessageIds;
    if (
      !allowDraft ||
      !Array.isArray(ids) ||
      ids.length < 1 ||
      ids.length > 6 ||
      ids.some((id) => typeof id !== 'string' || !id || id.length > 128) ||
      new Set(ids).size !== ids.length ||
      'searchQuery' in parsed ||
      'stickerId' in parsed ||
      'endConversation' in parsed
    )
      throw new Error('NPC returned an invalid draft decision.');
    return {
      kind: 'draft',
      sourceMessageIds: ids as string[],
      reply: validatePrivateNpcReply(parsed.reply),
    };
  }
  if (parsed && typeof parsed === 'object' && 'searchQuery' in parsed) {
    if (
      !allowSearch ||
      typeof parsed.searchQuery !== 'string' ||
      !parsed.searchQuery.trim() ||
      parsed.searchQuery.trim().length > 240 ||
      'reply' in parsed ||
      'stickerId' in parsed ||
      /[\r\n\x00-\x1f]/.test(parsed.searchQuery)
    ) {
      throw new Error('NPC returned an invalid search decision.');
    }
    return { kind: 'search', query: parsed.searchQuery.trim() };
  }
  return { kind: 'reply', turn: parsePrivateNpcChatTurn(content) };
}

export const MAX_PRIVATE_NPC_REPLY_CHARACTERS = 1_000;
export const MAX_PRIVATE_NPC_REPLY_BYTES = 2_048;

export function validatePrivateNpcReply(reply: unknown) {
  if (typeof reply !== 'string' || !reply.trim()) {
    throw new Error('NPC returned an invalid reply.');
  }
  const normalized = reply.trim();
  if (
    Array.from(normalized).length > MAX_PRIVATE_NPC_REPLY_CHARACTERS ||
    new TextEncoder().encode(normalized).byteLength > MAX_PRIVATE_NPC_REPLY_BYTES
  ) {
    throw new Error('NPC returned an oversized reply.');
  }
  return normalized;
}

export function parsePrivateNpcChatTurn(content: string): PrivateNpcChatTurn {
  let parsed: unknown;
  try {
    parsed = parseLlmJsonObject(content);
  } catch {
    throw new Error('NPC returned invalid JSON.');
  }

  if (!parsed || typeof parsed !== 'object' || !('reply' in parsed)) {
    throw new Error('NPC returned an invalid reply.');
  }

  const emotion = parseNpcEmotion((parsed as { emotion?: unknown }).emotion);
  const reply = (parsed as { reply?: unknown }).reply;
  const endConversation = (parsed as { endConversation?: unknown }).endConversation;
  const stickerId = validateChatSticker((parsed as { stickerId?: unknown }).stickerId);

  return {
    text: validatePrivateNpcReply(reply === '' && stickerId ? stickerMeaning(stickerId) : reply),
    endConversation: endConversation === true,
    ...(stickerId ? { stickerId } : {}),
    ...(emotion ? { emotion } : {}),
  };
}

/** Generated replies must match the requested shape before entering player history.
 * Keep the historical parser permissive for older stored records and callers.
 */
export function validateGeneratedNpcReplyShape(content: string) {
  // Live generations must be a whole object. The legacy parser deliberately
  // extracts embedded objects, which would silently accept an array wrapper.
  const normalized = content
    .trim()
    .replace(/^```(?:json)?\s*([\s\S]*?)\s*```$/i, '$1')
    .trim();
  let value: unknown;
  try {
    value = JSON.parse(normalized);
  } catch {
    throw new Error('NPC returned invalid JSON.');
  }
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new Error('NPC returned an invalid reply shape.');
  const parsed = value as Record<string, unknown>;
  if (!('reply' in parsed)) return; // Search/draft decisions have their own validators.
  if (
    typeof parsed.endConversation !== 'boolean' ||
    Object.keys(parsed).some(
      (key) => !['reply', 'endConversation', 'stickerId', 'emotion'].includes(key),
    )
  ) {
    throw new Error('NPC returned an invalid reply shape.');
  }
}
