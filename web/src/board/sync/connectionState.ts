export type ConnectionState = 'connecting' | 'connected' | 'reconnecting' | 'offline' | 'denied';

interface ConnectionFacts {
  socket: 'connecting' | 'connected' | 'disconnected';
  online: boolean;
  /** The server refused this user for good (bad token or no access to the board). */
  denied: boolean;
  everConnected: boolean;
  /** The socket is open but the server could not check access yet; authentication is being retried. */
  authRetrying?: boolean;
}

/** What the connection badge shows, from the provider's socket status and the browser's online flag. */
export function connectionState({ socket, online, denied, everConnected, authRetrying = false }: ConnectionFacts): ConnectionState {
  if (denied) return 'denied';
  // Checked before the socket: after the network drops, a dead socket can still look open for a while.
  if (!online) return 'offline';
  if (socket === 'connected' && !authRetrying) return 'connected';
  return everConnected ? 'reconnecting' : 'connecting';
}

/**
 * Reasons from the realtime server's permission-denied message that will not change on retry: the token is not
 * valid or the user has no access to the board. Anything else (for example "unavailable" while the server cannot
 * reach the API) is temporary, so the client retries authentication.
 */
const FINAL_DENIALS: ReadonlySet<string> = new Set(['no-access', 'invalid-token']);

export function isFinalDenial(reason: string | undefined): boolean {
  return reason !== undefined && FINAL_DENIALS.has(reason);
}

/**
 * Close code the realtime engine uses when this user's access changed while connected (token expired, access
 * revoked, or role moved between editing and read-only). The provider simply reconnects; the board page then
 * re-reads the user's role.
 */
export const ACCESS_CHANGED_CLOSE_CODE = 4205;

export function isAccessChange(closeCode: number | undefined): boolean {
  return closeCode === ACCESS_CHANGED_CLOSE_CODE;
}
