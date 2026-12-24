/**
 * This browser's IndexedDB copies of boards (y-indexeddb), one database per user and board. Keeping the user id
 * in the name means another person signing in on the same browser never loads someone else's unsynced edits,
 * and signing out can remove exactly this user's copies.
 */
const PREFIX = 'mirro-board-';
const REGISTRY_KEY = 'mirro.boardCopies';

export function boardDbName(userId: string, boardId: string): string {
  return `${PREFIX}${userId}-${boardId}`;
}

/** The names among `names` that hold this user's board copies. */
export function dbNamesForUser(names: Iterable<string>, userId: string): string[] {
  const prefix = `${PREFIX}${userId}-`;
  return [...new Set(names)].filter((name) => name.startsWith(prefix));
}

/** The registry of database names, tolerant of a missing or damaged entry. */
export function parseRegistry(raw: string | null): string[] {
  try {
    const value: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(value) ? value.filter((name): name is string => typeof name === 'string') : [];
  } catch {
    return [];
  }
}

/** Notes a board copy, so sign-out finds it even in browsers without `indexedDB.databases()`. */
export function rememberBoardDb(name: string): void {
  try {
    const names = parseRegistry(localStorage.getItem(REGISTRY_KEY));
    if (!names.includes(name)) localStorage.setItem(REGISTRY_KEY, JSON.stringify([...names, name]));
  } catch {
    // Storage blocked or full: indexedDB.databases() still lists the copy where it is supported.
  }
}

/** Deletes every board copy of this user. A copy still open is deleted as soon as its board closes. */
export async function clearUserBoardCopies(userId: string): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  const known = parseRegistry(localStorage.getItem(REGISTRY_KEY));
  let listed: string[] = [];
  try {
    const databases = (await indexedDB.databases?.()) ?? [];
    listed = databases.flatMap((db) => (db.name ? [db.name] : []));
  } catch {
    // Not supported: rely on the registry.
  }
  const doomed = dbNamesForUser([...known, ...listed], userId);
  await Promise.all(doomed.map(deleteDatabase));
  try {
    localStorage.setItem(REGISTRY_KEY, JSON.stringify(known.filter((name) => !doomed.includes(name))));
  } catch {
    // Ignore: a stale registry entry only costs one extra delete next time.
  }
}

function deleteDatabase(name: string): Promise<void> {
  return new Promise((resolve) => {
    const request = indexedDB.deleteDatabase(name);
    // "blocked" means the board is still open; the browser finishes the delete once it closes.
    request.onsuccess = request.onerror = request.onblocked = () => resolve();
  });
}
