import { canStudentSendChatSticker } from '../../../data/chatStickers';

export type StoredChatDraft = {
  text: string;
  requestId: string | null;
  stickerId?: string;
  search?: boolean;
};

export function readStoredChatDraft(storageKey: string): StoredChatDraft {
  if (typeof window === 'undefined') return { text: '', requestId: null };
  try {
    const value = window.sessionStorage.getItem(storageKey);
    if (!value) return { text: '', requestId: null };
    const parsed = JSON.parse(value) as Partial<StoredChatDraft>;
    const allowedSticker =
      typeof parsed.stickerId === 'string' && canStudentSendChatSticker(parsed.stickerId);
    const removedSticker = typeof parsed.stickerId === 'string' && !allowedSticker;
    return {
      ...(allowedSticker ? { stickerId: parsed.stickerId } : {}),
      ...(parsed.search === true ? { search: true } : {}),
      text: typeof parsed.text === 'string' ? parsed.text : '',
      requestId: !removedSticker && typeof parsed.requestId === 'string' ? parsed.requestId : null,
    };
  } catch {
    return { text: '', requestId: null };
  }
}

export function writeStoredChatDraft(storageKey: string, draft: StoredChatDraft) {
  if (typeof window === 'undefined') return;
  try {
    if (!draft.text && !draft.requestId && !draft.stickerId) {
      window.sessionStorage.removeItem(storageKey);
      return;
    }
    window.sessionStorage.setItem(storageKey, JSON.stringify(draft));
  } catch {
    // The in-memory draft remains available when browser storage is unavailable.
  }
}

export function removeStoredChatDraft(storageKey: string) {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.removeItem(storageKey);
  } catch {
    // Nothing else is required after the server confirms the turn.
  }
}

export function createChatRequestId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `chat-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}
