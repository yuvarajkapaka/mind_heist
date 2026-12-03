import type { Session } from '@shared';

/**
 * Identity persistence. sessionStorage is per-tab (so 3 test tabs in one browser are 3 players,
 * and a refresh keeps you in place). localStorage is the fallback that survives the tab being closed
 * on a phone. Server tokens make the stored playerId unforgeable.
 */
const KEY = 'mh.session';
const NAME_KEY = 'mh.name';

function read(store: Storage): Session | null {
  try {
    const raw = store.getItem(KEY);
    if (!raw) return null;
    const s = JSON.parse(raw) as Session;
    return s && typeof s.code === 'string' && typeof s.playerId === 'string' && typeof s.token === 'string' ? s : null;
  } catch {
    return null;
  }
}

export function loadSession(): { session: Session; fromTab: boolean } | null {
  const tab = read(sessionStorage);
  if (tab) return { session: tab, fromTab: true };
  const local = read(localStorage);
  return local ? { session: local, fromTab: false } : null;
}

export function saveSession(s: Session) {
  const raw = JSON.stringify(s);
  try {
    sessionStorage.setItem(KEY, raw);
    localStorage.setItem(KEY, raw);
  } catch {
    /* private mode */
  }
}

export function clearSession() {
  try {
    sessionStorage.removeItem(KEY);
    localStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
}

export function lastName(): string {
  try {
    return localStorage.getItem(NAME_KEY) ?? '';
  } catch {
    return '';
  }
}
export function rememberName(n: string) {
  try {
    localStorage.setItem(NAME_KEY, n);
  } catch {
    /* ignore */
  }
}
