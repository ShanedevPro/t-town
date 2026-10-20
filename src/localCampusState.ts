const TTOWN_TRANSIENT_KEY_PREFIXES = ['ttown:npc-chat-draft:', 'ttown:entry-handoff'] as const;

const PUBLIC_VISITOR_CAMPUS_KEY = 'ttown:public-visitor-campus:v1';
const PUBLIC_VISITOR_INTENT_KEY = 'ttown:public-visitor-intent:v1';

export const PUBLIC_VISITOR_CAMPUS_IDS = ['thu_town'] as const;
export type PublicVisitorCampusId = (typeof PUBLIC_VISITOR_CAMPUS_IDS)[number];
export type PublicVisitorIntent = {
  campusId: PublicVisitorCampusId;
  next: 'beta_application';
};

function sessionStorageTarget(storage?: Storage) {
  return storage ?? (typeof window === 'undefined' ? undefined : window.sessionStorage);
}

export function isPublicVisitorCampusId(value: unknown): value is PublicVisitorCampusId {
  return (
    typeof value === 'string' && PUBLIC_VISITOR_CAMPUS_IDS.includes(value as PublicVisitorCampusId)
  );
}

export function readPublicVisitorCampusId(storage?: Storage): PublicVisitorCampusId | null {
  const target = sessionStorageTarget(storage);
  if (!target) return null;

  try {
    const value = target.getItem(PUBLIC_VISITOR_CAMPUS_KEY);
    if (isPublicVisitorCampusId(value)) return value;
    if (value !== null) target.removeItem(PUBLIC_VISITOR_CAMPUS_KEY);
  } catch {
    // Public Visitor remains available without persistence when storage is disabled.
  }
  return null;
}

export function savePublicVisitorCampusId(campusId: PublicVisitorCampusId, storage?: Storage) {
  const target = sessionStorageTarget(storage);
  if (!target || !isPublicVisitorCampusId(campusId)) return false;

  try {
    target.setItem(PUBLIC_VISITOR_CAMPUS_KEY, campusId);
    return true;
  } catch {
    return false;
  }
}

export function clearPublicVisitorCampusId(storage?: Storage) {
  const target = sessionStorageTarget(storage);
  if (!target) return;
  try {
    target.removeItem(PUBLIC_VISITOR_CAMPUS_KEY);
  } catch {
    // Navigating away from the public shell must not depend on storage availability.
  }
}

function parsePublicVisitorIntent(value: string | null): PublicVisitorIntent | null {
  if (!value) return null;
  try {
    const parsed: unknown = JSON.parse(value);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    const record = parsed as Record<string, unknown>;
    const keys = Object.keys(record).sort();
    if (keys.length !== 2 || keys[0] !== 'campusId' || keys[1] !== 'next') return null;
    if (!isPublicVisitorCampusId(record.campusId) || record.next !== 'beta_application')
      return null;
    return { campusId: record.campusId, next: 'beta_application' };
  } catch {
    return null;
  }
}

export function readPublicVisitorIntent(storage?: Storage): PublicVisitorIntent | null {
  const target = sessionStorageTarget(storage);
  if (!target) return null;

  try {
    const intent = parsePublicVisitorIntent(target.getItem(PUBLIC_VISITOR_INTENT_KEY));
    if (!intent && target.getItem(PUBLIC_VISITOR_INTENT_KEY) !== null) {
      target.removeItem(PUBLIC_VISITOR_INTENT_KEY);
    }
    return intent;
  } catch {
    return null;
  }
}

export function savePublicVisitorBetaApplicationIntent(
  campusId: PublicVisitorCampusId,
  storage?: Storage,
) {
  const target = sessionStorageTarget(storage);
  if (!target || !isPublicVisitorCampusId(campusId)) return false;

  try {
    const intent: PublicVisitorIntent = { campusId, next: 'beta_application' };
    target.setItem(PUBLIC_VISITOR_INTENT_KEY, JSON.stringify(intent));
    return true;
  } catch {
    return false;
  }
}

export function consumePublicVisitorIntent(storage?: Storage): PublicVisitorIntent | null {
  const target = sessionStorageTarget(storage);
  if (!target) return null;

  const intent = readPublicVisitorIntent(target);
  try {
    target.removeItem(PUBLIC_VISITOR_INTENT_KEY);
  } catch {
    // Consumption is best-effort when the browser disables storage mid-session.
  }
  return intent;
}

export function clearPublicVisitorHandoffState(storage?: Storage) {
  const target = sessionStorageTarget(storage);
  if (!target) return;
  try {
    target.removeItem(PUBLIC_VISITOR_CAMPUS_KEY);
    target.removeItem(PUBLIC_VISITOR_INTENT_KEY);
  } catch {
    // Authentication and sign-out must continue if storage is disabled.
  }
}

export function clearLocalCampusHandoffState(storage?: Storage) {
  const target = sessionStorageTarget(storage);
  if (!target) return;

  try {
    const keys = Array.from({ length: target.length }, (_, index) => target.key(index)).filter(
      (key): key is string => Boolean(key),
    );
    for (const key of keys) {
      if (TTOWN_TRANSIENT_KEY_PREFIXES.some((prefix) => key.startsWith(prefix))) {
        target.removeItem(key);
      }
    }
  } catch {
    // Browser session invalidation must continue if storage is disabled.
  }
}
