import { useMemo, useSyncExternalStore } from 'react';
import type * as Y from 'yjs';

const STACK_EVENTS = ['stack-item-added', 'stack-item-popped', 'stack-cleared'] as const;

/** Whether this user's undo and redo stacks have anything in them, for the toolbar buttons. */
export function useUndoState(undoManager: Y.UndoManager): { canUndo: boolean; canRedo: boolean } {
  const source = useMemo(() => {
    let state = { canUndo: false, canRedo: false };
    const read = () => {
      const canUndo = undoManager.canUndo();
      const canRedo = undoManager.canRedo();
      if (canUndo !== state.canUndo || canRedo !== state.canRedo) state = { canUndo, canRedo };
      return state;
    };
    return {
      subscribe(listener: () => void) {
        STACK_EVENTS.forEach((event) => undoManager.on(event, listener));
        return () => STACK_EVENTS.forEach((event) => undoManager.off(event, listener));
      },
      getSnapshot: read,
    };
  }, [undoManager]);

  return useSyncExternalStore(source.subscribe, source.getSnapshot);
}
