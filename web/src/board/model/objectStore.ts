import type * as Y from 'yjs';
import type { ObjectMap } from './scene';
import type { BoardObject } from './types';
import { readObject, type ObjectsMap } from './yObjects';

/** Runs `fn` later and returns a function that cancels it. */
export type Scheduler = (fn: () => void) => () => void;

const nextAnimationFrame: Scheduler = (fn) => {
  const handle = requestAnimationFrame(fn);
  return () => cancelAnimationFrame(handle);
};

/** Ids of the objects touched by one transaction, from the events of `observeDeep` on the objects map. */
export function changedObjectIds(events: ReadonlyArray<Y.YEvent<Y.AbstractType<unknown>>>): Set<string> {
  const ids = new Set<string>();
  for (const event of events) {
    // path[0] is the object id for a change inside an object (its map or its Y.Text);
    // an empty path means objects were added to or removed from the objects map itself.
    if (event.path.length > 0) ids.add(String(event.path[0]));
    else for (const key of event.changes.keys.keys()) ids.add(key);
  }
  return ids;
}

/**
 * Next snapshot: the given ids are read again (or dropped if gone) and every other object keeps its identity,
 * so memoised object views skip re-rendering. No full-board conversion on each change.
 */
export function applyObjectChanges(
  previous: ObjectMap,
  ids: Iterable<string>,
  read: (id: string) => BoardObject | null,
): ObjectMap {
  const next = new Map(previous);
  for (const id of ids) {
    const object = read(id);
    if (object) next.set(id, object);
    else next.delete(id);
  }
  return next;
}

/** Keeps an immutable `Map<id, BoardObject>` in step with the Yjs objects map, for `useSyncExternalStore`. */
export class ObjectStore {
  private snapshot: ObjectMap;
  private readonly pending = new Set<string>();
  private cancelFlush: (() => void) | null = null;
  private readonly listeners = new Set<() => void>();

  constructor(
    private readonly objects: ObjectsMap,
    private readonly schedule: Scheduler = nextAnimationFrame,
  ) {
    this.snapshot = applyObjectChanges(new Map(), objects.keys(), this.read);
    objects.observeDeep(this.onChange);
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getSnapshot = () => this.snapshot;

  destroy() {
    this.cancelFlush?.();
    this.objects.unobserveDeep(this.onChange);
    this.listeners.clear();
  }

  private read = (id: string) => {
    const map = this.objects.get(id);
    return map ? readObject(id, map) : null;
  };

  private onChange = (events: Array<Y.YEvent<Y.AbstractType<unknown>>>, transaction: Y.Transaction) => {
    for (const id of changedObjectIds(events)) this.pending.add(id);
    // Edits made in this browser show at once; remote bursts (six people dragging) collapse into one render per frame.
    if (transaction.local) this.flush();
    else this.cancelFlush ??= this.schedule(this.flush);
  };

  /** Applies pending remote changes now, for callers that read the snapshot right after a sync. */
  flush = () => {
    this.cancelFlush?.();
    this.cancelFlush = null;
    if (this.pending.size === 0) return;
    this.snapshot = applyObjectChanges(this.snapshot, this.pending, this.read);
    this.pending.clear();
    this.listeners.forEach((listener) => listener());
  };
}
