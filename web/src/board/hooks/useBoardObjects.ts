import { useSyncExternalStore } from 'react';
import type { ObjectStore } from '../model/objectStore';
import type { ObjectMap } from '../model/scene';

/** The board's objects as an immutable map; re-renders when any object changes. */
export function useBoardObjects(store: ObjectStore): ObjectMap {
  return useSyncExternalStore(store.subscribe, store.getSnapshot);
}
