const KEY = 'mirro.token';

/**
 * The signed-in token lives in localStorage. A tab opened from an eval link (`?token=`) keeps its own token in
 * sessionStorage, so it acts as that user without signing out the other tabs.
 */
export function getToken(): string | null {
  return sessionStorage.getItem(KEY) ?? localStorage.getItem(KEY);
}

export function saveToken(token: string): void {
  sessionStorage.removeItem(KEY);
  localStorage.setItem(KEY, token);
}

export function saveTabToken(token: string): void {
  sessionStorage.setItem(KEY, token);
}

export function clearToken(): void {
  sessionStorage.removeItem(KEY);
  localStorage.removeItem(KEY);
}
