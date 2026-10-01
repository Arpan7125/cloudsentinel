import { useMemo } from 'react';

export interface CurrentUser {
  username: string;
  role: string;
}

/**
 * The signed-in user, as returned by the login endpoint and stored at sign-in.
 *
 * Returns null when nobody is signed in or the stored value is unreadable —
 * callers render "Not signed in" rather than a placeholder identity.
 */
export function useCurrentUser(): CurrentUser | null {
  return useMemo(() => {
    const raw = localStorage.getItem('cs-user');
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw);
      if (typeof parsed?.username !== 'string') return null;
      return { username: parsed.username, role: parsed.role ?? 'Unknown' };
    } catch {
      return null;
    }
  }, []);
}
