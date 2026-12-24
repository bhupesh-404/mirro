import type Konva from 'konva';
import { useMemo, useRef, type RefObject } from 'react';
import type { BoardEditor } from '../model/boardEditor';
import type { ObjectStore } from '../model/objectStore';
import { settleMove, withFrameContents } from '../model/scene';
import type { Point } from '../model/types';

type KonvaDragEvent = Konva.KonvaEventObject<DragEvent>;

export interface DragHandlers {
  onDragStart: (event: KonvaDragEvent) => void;
  onDragMove: (event: KonvaDragEvent) => void;
  onDragEnd: (event: KonvaDragEvent) => void;
}

interface DragState {
  /** The node under the pointer. The offset is measured on it alone. */
  leader: Konva.Node;
  ids: string[];
  start: Map<string, Point>;
  /** Where the leader was when the drag began. */
  origin: Point;
  dx: number;
  dy: number;
  frame: number | null;
}

/**
 * Konva moves the node under the pointer; we write the new positions of everything that moves with it
 * (the rest of the selection and the contents of dragged frames) into Yjs at most once per animation frame.
 * Others see the move live, and the whole drag is one undo step.
 *
 * With several objects selected, Konva's Transformer starts a drag on every other selected node too, which
 * fires their dragstart and dragmove. Those followers are ignored: only the leader's offset is used, so the
 * group moves exactly with the pointer.
 */
export function useObjectDrag(store: ObjectStore, editor: BoardEditor, selection: RefObject<readonly string[]>): DragHandlers {
  const drag = useRef<DragState | null>(null);

  return useMemo(() => {
    const commit = () => {
      const state = drag.current;
      if (!state) return;
      state.frame = null;
      editor.update(
        state.ids.map((id) => {
          const start = state.start.get(id)!;
          return [id, { x: start.x + state.dx, y: start.y + state.dy }] as const;
        }),
      );
    };

    return {
      onDragStart(event) {
        // A follower started by the Transformer while the leader's drag is running.
        if (drag.current?.leader.isDragging()) return;
        const id = event.target.id();
        store.flush();
        const objects = store.getSnapshot();
        const picked = selection.current.includes(id) ? selection.current : [id];
        const ids = withFrameContents(picked, objects);
        drag.current = {
          leader: event.target,
          ids,
          start: new Map(ids.map((objectId) => [objectId, { x: objects.get(objectId)!.x, y: objects.get(objectId)!.y }])),
          origin: event.target.position(),
          dx: 0,
          dy: 0,
          frame: null,
        };
        editor.beginGesture();
      },
      onDragMove(event) {
        const state = drag.current;
        if (!state || event.target !== state.leader) return;
        state.dx = event.target.x() - state.origin.x;
        state.dy = event.target.y() - state.origin.y;
        state.frame ??= requestAnimationFrame(commit);
      },
      onDragEnd() {
        // Konva ends every dragged node at once; the first dragend finishes the gesture, the rest find no state.
        const state = drag.current;
        if (!state) return;
        if (state.frame !== null) cancelAnimationFrame(state.frame);
        // One last transaction: final positions, frame membership, and the stored line of attached connectors.
        store.flush();
        editor.update(
          settleMove(
            store.getSnapshot(),
            state.ids.map((id) => {
              const start = state.start.get(id)!;
              return [id, { x: start.x + state.dx, y: start.y + state.dy }] as const;
            }),
          ),
        );
        editor.endGesture();
        drag.current = null;
      },
    };
  }, [store, editor, selection]);
}
