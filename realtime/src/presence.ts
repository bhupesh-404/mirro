import type { Extension } from "@hocuspocus/server";
import type { ConnectionContext } from "./auth.js";
import { isPlainObject } from "./schema.js";

/**
 * Presence (Yjs awareness, contract section 10) is relayed as the client sends it, so the server pins
 * down the parts others rely on: `user.id` and `user.name` always come from the connection's verified token
 * (nobody can show up as someone else), and one client's state may not exceed `MAX_PRESENCE_STATE_BYTES`
 * (nobody can push huge blobs to every collaborator). Other fields (color, cursor, selection) pass unchanged.
 */

export const MAX_PRESENCE_STATE_BYTES = 16 * 1024;

/**
 * Rewrites an inbound awareness update in place (the map Hocuspocus re-encodes and broadcasts).
 * `context` is undefined for updates that did not come from a client connection, e.g. relayed from another
 * engine copy through Redis, which already applied these rules; those are left alone.
 */
export function sanitizePresence(
  states: Map<number, Record<string, unknown>>,
  context: Pick<ConnectionContext, "userId" | "name"> | undefined,
): void {
  if (!context?.userId) return;
  for (const [clientId, state] of states) {
    if (!isPlainObject(state) || Buffer.byteLength(JSON.stringify(state)) > MAX_PRESENCE_STATE_BYTES) {
      states.delete(clientId);
      continue;
    }
    const user = isPlainObject(state.user) ? state.user : {};
    state.user = { ...user, id: context.userId, name: context.name };
  }
}

export function presenceExtension(): Extension {
  return {
    extensionName: "MirroPresence",
    beforeHandleAwareness: async ({ states, context }) => {
      sanitizePresence(states, context as ConnectionContext | undefined);
    },
  };
}
