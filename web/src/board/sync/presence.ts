import type { Point } from '../model/types';

/** How often this browser sends its cursor (contract section 10: at most every 50 ms). */
export const PRESENCE_INTERVAL_MS = 50;

export interface PresenceUser {
  id: string;
  name: string;
  color: string;
}

/** Awareness state of one browser, in world coordinates (contract section 10). */
export interface PresenceState {
  user: PresenceUser;
  cursor: Point | null;
  selection: string[];
}

export interface Peer extends PresenceState {
  clientId: number;
}

function isPresenceUser(value: unknown): value is PresenceUser {
  const user = value as PresenceUser | undefined;
  return typeof user?.id === 'string' && typeof user.name === 'string' && typeof user.color === 'string';
}

/** Other browsers on the board, skipping our own state and any state that is not (yet) a Mirro presence. */
export function peersFrom(states: ReadonlyMap<number, Record<string, unknown>>, ownClientId: number): Peer[] {
  const peers: Peer[] = [];
  states.forEach((state, clientId) => {
    if (clientId === ownClientId || !isPresenceUser(state.user)) return;
    const cursor = state.cursor as Point | null | undefined;
    peers.push({
      clientId,
      user: state.user,
      cursor: cursor && Number.isFinite(cursor.x) && Number.isFinite(cursor.y) ? cursor : null,
      selection: Array.isArray(state.selection) ? (state.selection as string[]) : [],
    });
  });
  return peers;
}

/** One entry per person, even when they have the board open in several tabs. */
export function uniqueUsers(peers: readonly Peer[]): PresenceUser[] {
  const byId = new Map<string, PresenceUser>();
  for (const peer of peers) byId.set(peer.user.id, peer.user);
  return [...byId.values()];
}
