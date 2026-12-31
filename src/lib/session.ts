/**
 * The id of the signed-in session, read from the access token. For display
 * only: the server decides what a token may do.
 */
export function currentSessionId(): string | null {
  const payload = localStorage.getItem('cs-token')?.split('.')[1];
  if (!payload) return null;
  try {
    return JSON.parse(atob(payload.replace(/-/g, '+').replace(/_/g, '/'))).sid ?? null;
  } catch {
    return null;
  }
}

const ENDED_KEY = 'cs-session-ended';

/** Remembers, for the sign-in page, that a session ended without the user signing out. */
export function markSessionEnded() {
  sessionStorage.setItem(ENDED_KEY, '1');
}

export function sessionEnded(): boolean {
  return sessionStorage.getItem(ENDED_KEY) === '1';
}

export function clearSessionEnded() {
  sessionStorage.removeItem(ENDED_KEY);
}
