import type Konva from 'konva';
import { useCallback, useEffect, useMemo, useRef, useState, type Dispatch } from 'react';
import { Layer, Stage } from 'react-konva';
import { useBoard } from '../BoardContext';
import type { BoardUi, BoardUiAction } from '../boardUi';
import { useBoardObjects } from '../hooks/useBoardObjects';
import { useLatest } from '../hooks/useLatest';
import { useSpaceHeld } from '../hooks/useSpaceHeld';
import type { BoardEditor } from '../model/boardEditor';
import { hasEditableText } from '../model/defaults';
import { cullArea, gridGap, screenToWorld, visibleWorldRect, zoomAt, type Size, type Viewport } from '../model/geometry';
import type { ObjectStore } from '../model/objectStore';
import { connectorGeometryPatches, cullObjects, frameMembershipPatches, lookupIn, mergePatches, sortForRender } from '../model/scene';
import type { ObjectPatch } from '../model/types';
import { useViewport } from '../viewportStore';
import styles from './Canvas.module.css';
import { isRealDoubleClick, type Press } from './doubleClick';
import { DraftShape } from './DraftShape';
import { NodeRegistry } from './nodeRegistry';
import { ObjectLayer } from './ObjectLayer';
import { objectIdOf } from './objectNames';
import { PresenceLayer } from './PresenceLayer';
import { SelectionTransformer } from './SelectionTransformer';
import { TextEditor } from './TextEditor';
import { useCanvasGestures } from './useCanvasGestures';
import { useCursorBroadcast } from './useCursorBroadcast';
import { useObjectDrag } from './useObjectDrag';

interface BoardCanvasProps {
  ui: BoardUi;
  dispatch: Dispatch<BoardUiAction>;
  size: Size;
  commentCounts: ReadonlyMap<string, number>;
}

/** Below this zoom text is too small to read; skipping it keeps zoomed-out boards fast. */
const TEXT_MIN_SCALE = 0.3;
const ZOOM_SPEED = 0.002;
const WHEEL_LINE_PX = 16;
/** The view counts as still moving until this long after the last wheel event. */
const WHEEL_IDLE_MS = 150;

export function BoardCanvas({ ui, dispatch, size, commentCounts }: BoardCanvasProps) {
  const { session, can, viewport: viewportStore } = useBoard();
  const { store, editor, awareness } = session;
  const objects = useBoardObjects(store);
  const viewport = useViewport(viewportStore);
  const spaceHeld = useSpaceHeld();
  const selectionRef = useLatest(ui.selection);
  const dragHandlers = useObjectDrag(store, editor, selectionRef);
  const cursor = useCursorBroadcast(awareness, viewportStore);

  const sorted = useMemo(() => sortForRender(objects.values()), [objects]);
  const lookup = useMemo(() => lookupIn(objects), [objects]);
  const selected = useMemo(() => new Set(ui.selection), [ui.selection]);
  const keep = useMemo(() => new Set(ui.editingId ? [...ui.selection, ui.editingId] : ui.selection), [ui.selection, ui.editingId]);
  // Primitive deps: the area only changes when the view leaves its grid cell (see cullArea).
  const area = cullArea(visibleWorldRect(viewport, size));
  const visible = useMemo(
    () => cullObjects(sorted, { x: area.x, y: area.y, w: area.w, h: area.h }, lookup, keep),
    [sorted, area.x, area.y, area.w, area.h, lookup, keep],
  );

  const gestures = useCanvasGestures({ viewport: viewportStore, store, editor, ui, dispatch, canEdit: can.edit, spaceHeld, sorted });
  const presses = useRef<Press[]>([]);
  const [registry] = useState(() => new NodeRegistry());
  const [wheeling, markWheel] = useRecentFlag(WHEEL_IDLE_MS);
  // Nothing can be clicked mid-pan or mid-zoom, so the object layer stops redrawing its hit canvas meanwhile.
  const viewMoving = gestures.panning || wheeling;
  useDropUntouchedText(ui.editingId, store, editor);
  const draggable = can.edit && ui.tool === 'select' && !spaceHeld;
  const showText = viewport.scale >= TEXT_MIN_SCALE;
  const editingObject = ui.editingId ? objects.get(ui.editingId) : undefined;

  const handleWheel = (event: Konva.KonvaEventObject<WheelEvent>) => {
    event.evt.preventDefault();
    const pointer = event.target.getStage()?.getPointerPosition();
    if (!pointer) return;
    const { deltaX, deltaY, deltaMode, ctrlKey, metaKey, shiftKey } = event.evt;
    const unit = deltaMode === WheelEvent.DOM_DELTA_LINE ? WHEEL_LINE_PX : 1;
    if (ctrlKey || metaKey) {
      // Ctrl/Cmd + wheel, and trackpad pinch (which browsers report as Ctrl + wheel), zoom around the cursor.
      viewportStore.set((v) => zoomAt(v, pointer, v.scale * Math.exp(-deltaY * unit * ZOOM_SPEED)));
      return;
    }
    // Shift + mouse wheel scrolls sideways.
    const [dx, dy] = shiftKey && deltaX === 0 ? [deltaY, 0] : [deltaX, deltaY];
    viewportStore.set((v) => ({ ...v, x: v.x - dx * unit, y: v.y - dy * unit }));
  };

  const handlePointerDown = (event: Konva.KonvaEventObject<PointerEvent>) => {
    presses.current = [...presses.current.slice(-1), { x: event.evt.clientX, y: event.evt.clientY, tool: ui.tool }];
    gestures.onPointerDown(event);
  };

  const handleDoubleClick = (event: Konva.KonvaEventObject<MouseEvent>) => {
    if (!can.edit || ui.tool !== 'select' || !isRealDoubleClick(presses.current)) return;
    const id = objectIdOf(event.target);
    const object = id ? objects.get(id) : undefined;
    if (object && hasEditableText(object.type)) {
      dispatch({ type: 'editStarted', id: object.id });
      return;
    }
    // Double-click on empty canvas drops a sticky note there.
    const pointer = event.target.getStage()?.getPointerPosition();
    if (object || !pointer) return;
    const at = screenToWorld(pointer, viewport);
    editor.inOneStep(() => {
      const [note] = editor.add([{ type: 'sticky', x: at.x - 100, y: at.y - 100 }]);
      dispatch({ type: 'created', id: note.id, edit: true });
    });
  };

  const handleResize = (patches: Array<[string, ObjectPatch]>) => {
    editor.update(patches);
    const resizedFrame = patches.some(([id]) => objects.get(id)?.type === 'frame');
    const after = store.getSnapshot();
    const resized = patches.map(([id]) => id);
    editor.update(
      mergePatches(frameMembershipPatches(after, resizedFrame ? after.keys() : resized), connectorGeometryPatches(after, resized)),
    );
    editor.endGesture();
  };

  const handleWheelEvent = (event: Konva.KonvaEventObject<WheelEvent>) => {
    markWheel();
    handleWheel(event);
  };

  return (
    <div
      className={styles.canvas}
      data-cursor={gestures.panning ? 'grabbing' : spaceHeld || ui.tool === 'hand' ? 'grab' : ui.tool === 'select' ? 'default' : 'crosshair'}
      style={gridStyle(viewport)}
      onPointerMove={cursor.onPointerMove}
      onPointerLeave={cursor.onPointerLeave}
    >
      <Stage
        width={size.width}
        height={size.height}
        x={viewport.x}
        y={viewport.y}
        scaleX={viewport.scale}
        scaleY={viewport.scale}
        onPointerDown={handlePointerDown}
        onWheel={handleWheelEvent}
        onDblClick={handleDoubleClick}
      >
        <ObjectLayer
          objects={visible}
          lookup={lookup}
          selected={selected}
          editingId={ui.editingId}
          draggable={draggable}
          showText={showText}
          commentCounts={commentCounts}
          dragHandlers={dragHandlers}
          registry={registry}
          listening={!viewMoving}
        />
        <Layer>
          <SelectionTransformer
            selection={ui.selection}
            objects={objects}
            registry={registry}
            editable={can.edit}
            onResizeStart={() => editor.beginGesture()}
            onResize={handleResize}
          />
          {gestures.draft && <DraftShape draft={gestures.draft} scale={viewport.scale} />}
        </Layer>
        <PresenceLayer awareness={awareness} objects={objects} scale={viewport.scale} />
      </Stage>
      {editingObject && (
        <TextEditor
          key={editingObject.id}
          object={editingObject}
          viewport={viewport}
          editor={editor}
          onDone={() => dispatch({ type: 'editEnded' })}
        />
      )}
    </div>
  );
}

/** A flag that turns on when `mark()` is called and off again after `idleMs` without another call. */
function useRecentFlag(idleMs: number): [boolean, () => void] {
  const [on, setOn] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (timer.current !== null) clearTimeout(timer.current);
  }, []);
  const mark = useCallback(() => {
    setOn(true);
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = setTimeout(() => setOn(false), idleMs);
  }, [idleMs]);
  return [on, mark];
}

/**
 * When text editing ends on a text box that is still empty, the box is removed: an empty text object is
 * invisible but still clickable. If nothing else happened since it was created, its creation is taken back,
 * so no undo step is left behind (see BoardEditor.discardEmpty).
 */
function useDropUntouchedText(editingId: string | null, store: ObjectStore, editor: BoardEditor) {
  const previous = useRef<string | null>(null);
  useEffect(() => {
    const ended = previous.current;
    previous.current = editingId;
    if (!ended || ended === editingId) return;
    store.flush();
    const object = store.getSnapshot().get(ended);
    if (object?.type === 'text' && object.text.trim() === '') editor.discardEmpty(ended);
  }, [editingId, store, editor]);
}

/** The dotted grid is a CSS background that follows the pan and zoom: no canvas drawing at all. */
function gridStyle(viewport: Viewport) {
  const gap = gridGap(viewport.scale);
  return {
    backgroundSize: `${gap}px ${gap}px`,
    backgroundPosition: `${viewport.x}px ${viewport.y}px`,
  };
}
