type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
const memory = new Map<string, string>();
function storage(): Store | undefined {
  try {
    return window.sessionStorage;
  } catch {
    return undefined;
  }
}
/** Reuse uncertain requests after closing the panel or reloading. */
export function pendingPetRequest(
  scope: string,
  operation: string,
  create: () => string,
  store = storage(),
) {
  const key = `ttown.pet-request.v1:${scope}:${operation}`;
  let saved: string | null | undefined;
  try {
    saved = store?.getItem(key);
  } catch {
    /* Storage may be unavailable. */
  }
  const id = saved || memory.get(key) || create();
  memory.set(key, id);
  try {
    store?.setItem(key, id);
  } catch {
    /* Keep the ID for this page session. */
  }
  return id;
}
export function completePetRequest(scope: string, operation: string, store = storage()) {
  const key = `ttown.pet-request.v1:${scope}:${operation}`;
  memory.delete(key);
  try {
    store?.removeItem(key);
  } catch {
    /* A duplicate confirmed ID cannot double-charge. */
  }
}

/** Clear private instructions and pending message text when this browser signs out. */
export function clearPetSession() {
  memory.clear();
  try {
    const session = window.sessionStorage;
    const keys = Array.from({ length: session.length }, (_, index) => session.key(index));
    for (const key of keys)
      if (key?.startsWith('ttown.pet-trip-draft.') || key?.startsWith('ttown.pet-request.'))
        session.removeItem(key);
  } catch {
    /* Sign-out must still work when session storage is blocked. */
  }
}
