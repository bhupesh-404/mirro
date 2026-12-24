import { getToken } from '../auth/tokenStore';

/** An error response from the API: `{"error":"not_found","message":"Board not found"}` plus the HTTP status. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  body?: unknown;
}

/** Sign-in calls, where a 401 means wrong credentials rather than an ended session. */
const CREDENTIAL_PATHS = ['/auth/login', '/auth/signup'];

/** A 401 on a request that carried a token means the session ended (expired, revoked, server secret rotated). */
export function isSessionExpiry(path: string, status: number, sentToken: boolean): boolean {
  return status === 401 && sentToken && !CREDENTIAL_PATHS.some((prefix) => path.startsWith(prefix));
}

let onSessionExpired: (() => void) | null = null;

/** Registered by the auth provider: signs out and sends the user to the login page (keeping the return path). */
export function setSessionExpiredHandler(handler: (() => void) | null): void {
  onSessionExpired = handler;
}

/** Calls `/api{path}` with the current token and returns the parsed JSON body (undefined for 204). */
export async function api<T>(path: string, { method = 'GET', body }: RequestOptions = {}): Promise<T> {
  const token = getToken();
  const headers: Record<string, string> = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';

  const response = await fetch(`/api${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await readJson(response);
  // Only if the token is still the current one: a late answer to a request sent before a new sign-in is ignored.
  if (isSessionExpiry(path, response.status, token !== null) && getToken() === token) onSessionExpired?.();
  if (!response.ok) {
    const problem = data as { error?: string; message?: string } | undefined;
    throw new ApiError(response.status, problem?.error ?? 'error', problem?.message || response.statusText);
  }
  return data as T;
}

/** The JSON body, or undefined when it is empty or not JSON (a proxy's HTML error page, for example). */
async function readJson(response: Response): Promise<unknown> {
  const text = await response.text();
  try {
    return text ? JSON.parse(text) : undefined;
  } catch {
    return undefined;
  }
}

/** A sentence for the user from any thrown value. */
export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message || `Request failed (${error.status})`;
  if (error instanceof TypeError) return 'Cannot reach the server. Check your connection.';
  return 'Something went wrong.';
}
