import { useMemo, type Dispatch } from 'react';
import { useBoard } from './BoardContext';
import type { BoardUi, BoardUiAction } from './boardUi';
import { useLatest } from './hooks/useLatest';
import {
  fitViewport,
  frameAt,
  freeSpot,
  lookupIn,
  nudgePatches,
  objectBounds,
  placeTemplate,
  unionRects,
  viewportCenter,
  zoomAt,
  type ObjectPatch,
  type Point,
  type Size,
  type TemplateKind,
} from './model';
import { SHAPES } from './shapes';
import { visibleArea } from './visibleArea';

export interface BoardActions {
  undo(): void;
  redo(): void;
  deleteSelection(): void;
  duplicateSelection(): void;
  nudgeSelection(dx: number, dy: number): void;
  /** Selects every object on the board (Ctrl/Cmd+A). */
  selectAll(): void;
  colorSelection(color: string): void;
  zoomBy(factor: number): void;
  resetZoom(): void;
  fitToContent(): void;
  /** Selects the objects and brings them into view. Pass `panelOpen` when a side panel is about to open. */
  focusObjects(ids: readonly string[], panelOpen?: boolean): void;
  insertTemplate(kind: TemplateKind): void;
  /** Adds a sticky note in the empty space nearest the middle of the view. */
  addVoiceNote(text: string): void;
  /** World point at the centre of the visible board, where new content is placed. */
  viewportCenter(): Point;
}

const FOCUS_PADDING = 160;

/** Board commands shared by the toolbar, keyboard shortcuts, menus, voice and AI panels. Stable across renders. */
export function useBoardActions(ui: BoardUi, dispatch: Dispatch<BoardUiAction>, size: Size): BoardActions {
  const { session, viewport } = useBoard();
  const latest = useLatest({ ui, size });

  return useMemo(() => {
    const { editor, store } = session;
    const selectedObjects = () => {
      const objects = store.getSnapshot();
      return latest.current.ui.selection.flatMap((id) => objects.get(id) ?? []);
    };
    const area = (panelOpen = latest.current.ui.panel !== null) => visibleArea(latest.current.size, panelOpen);
    const centre = () => viewportCenter(viewport.get(), area());
    const screenCentre = () => ({ x: area().width / 2, y: area().height / 2 });
    const showBounds = (ids: Iterable<string>, padding: number, panelOpen?: boolean) => {
      store.flush();
      const objects = store.getSnapshot();
      const lookup = lookupIn(objects);
      const bounds = unionRects([...ids].flatMap((id) => (objects.has(id) ? [objectBounds(objects.get(id)!, lookup)] : [])));
      if (bounds) viewport.set(fitViewport(bounds, area(panelOpen), padding));
    };

    return {
      undo: () => editor.undo(),
      redo: () => editor.redo(),
      deleteSelection() {
        editor.remove(latest.current.ui.selection);
        dispatch({ type: 'selected', ids: [] });
      },
      duplicateSelection() {
        const copies = editor.duplicate(selectedObjects());
        dispatch({ type: 'selected', ids: copies.map((copy) => copy.id) });
      },
      nudgeSelection(dx, dy) {
        store.flush();
        // One transaction: the move plus frame membership and attached connectors, as at the end of a drag.
        editor.update(nudgePatches(store.getSnapshot(), latest.current.ui.selection, dx, dy));
      },
      selectAll() {
        store.flush();
        dispatch({ type: 'selected', ids: [...store.getSnapshot().keys()] });
      },
      colorSelection(color) {
        // Connectors have no fill: their colour is the line.
        editor.update(selectedObjects().map((o): [string, ObjectPatch] => [o.id, o.type === 'connector' ? { stroke: color } : { fill: color }]));
      },
      zoomBy: (factor) => viewport.set((v) => zoomAt(v, screenCentre(), v.scale * factor)),
      resetZoom: () => viewport.set((v) => zoomAt(v, screenCentre(), 1)),
      fitToContent() {
        store.flush();
        const objects = store.getSnapshot();
        if (objects.size === 0) viewport.set({ x: 0, y: 0, scale: 1 });
        else showBounds(objects.keys(), 80);
      },
      focusObjects(ids, panelOpen) {
        showBounds(ids, FOCUS_PADDING, panelOpen);
        dispatch({ type: 'selected', ids });
      },
      insertTemplate(kind) {
        editor.inOneStep(() => {
          // Nearest empty space to the middle of the view, so a template never lands on top of existing content.
          store.flush();
          const objects = store.getSnapshot();
          const lookup = lookupIn(objects);
          const obstacles = [...objects.values()].map((o) => objectBounds(o, lookup));
          const created = editor.add(placeTemplate(kind, centre(), obstacles));
          showBounds(created.map((o) => o.id), FOCUS_PADDING);
        });
      },
      addVoiceNote(text) {
        store.flush();
        const objects = store.getSnapshot();
        const lookup = lookupIn(objects);
        // Frames are containers, not obstacles: dictating over a retro column fills that column.
        const obstacles = [...objects.values()].filter((o) => o.type !== 'frame').map((o) => objectBounds(o, lookup));
        const { w, h } = SHAPES.sticky.defaults;
        const c = centre();
        const note = { type: 'sticky' as const, text, ...freeSpot({ x: c.x - w / 2, y: c.y - h / 2 }, w, h, obstacles), w, h };
        const frameId = frameAt(objects.values(), note);
        editor.inOneStep(() => {
          editor.add([{ ...note, frameId }]);
        });
      },
      viewportCenter: centre,
    };
  }, [session, viewport, dispatch, latest]);
}
