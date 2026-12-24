import type Konva from 'konva';
import { useCallback, useState, type Dispatch } from 'react';
import { nextSelection, type BoardUi, type BoardUiAction, type CreateTool } from '../boardUi';
import { useLatest } from '../hooks/useLatest';
import type { BoardEditor } from '../model/boardEditor';
import { lineGeometry } from '../model/connectors';
import { TYPE_DEFAULTS } from '../model/defaults';
import { rectCenter, rectFromPoints, screenToWorld } from '../model/geometry';
import type { ObjectStore } from '../model/objectStore';
import { frameAt, frameMembershipPatches, hitTest, lookupIn, objectsInMarquee } from '../model/scene';
import type { BoardObject, Point } from '../model/types';
import type { ViewportStore } from '../viewportStore';
import type { Draft } from './DraftShape';
import { isCommentBadge, objectIdOf } from './objectNames';

type Gesture =
  | { kind: 'pan'; last: Point }
  | { kind: 'marquee'; origin: Point; additive: boolean }
  | { kind: 'create'; tool: CreateTool; origin: Point }
  | { kind: 'connect'; origin: Point; fromId: string | null };

export interface GestureContext {
  viewport: ViewportStore;
  store: ObjectStore;
  editor: BoardEditor;
  ui: BoardUi;
  dispatch: Dispatch<BoardUiAction>;
  canEdit: boolean;
  spaceHeld: boolean;
  /** Objects in paint order, for hit testing. */
  sorted: readonly BoardObject[];
}

/** Movement below this many screen pixels counts as a click, not a drag. */
const CLICK_TOLERANCE = 6;

/**
 * Pointer gestures that start on the stage: pan, marquee select, draw a new object, draw a connector.
 * (Dragging objects is Konva's own drag, see useObjectDrag.) Moves and the release are tracked on `window`,
 * so a gesture keeps working when the pointer leaves the canvas.
 */
export function useCanvasGestures(context: GestureContext) {
  const latest = useLatest(context);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [panning, setPanning] = useState(false);

  const onPointerDown = useCallback(
    (event: Konva.KonvaEventObject<PointerEvent>) => {
      const stage = event.target.getStage();
      const gesture = stage && startGesture(event, stage, latest.current);
      if (!stage || !gesture) return;

      const locate = (pointerEvent: PointerEvent) => {
        stage.setPointersPositions(pointerEvent);
        const screen = stage.getPointerPosition() ?? { x: 0, y: 0 };
        return { screen, world: screenToWorld(screen, latest.current.viewport.get()) };
      };
      const onMove = (pointerEvent: PointerEvent) => {
        const { screen, world } = locate(pointerEvent);
        if (gesture.kind === 'pan') {
          const dx = screen.x - gesture.last.x;
          const dy = screen.y - gesture.last.y;
          gesture.last = screen;
          latest.current.viewport.set((v) => ({ ...v, x: v.x + dx, y: v.y + dy }));
        } else {
          setDraft(draftFor(gesture, world, latest.current));
        }
      };
      const onUp = (pointerEvent: PointerEvent) => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onUp);
        finishGesture(gesture, locate(pointerEvent).world, latest.current);
        setDraft(null);
        setPanning(false);
      };
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onUp);
      if (gesture.kind === 'pan') setPanning(true);
    },
    [latest],
  );

  return { draft, panning, onPointerDown };
}

function startGesture(event: Konva.KonvaEventObject<PointerEvent>, stage: Konva.Stage, ctx: GestureContext): Gesture | null {
  const screen = stage.getPointerPosition();
  const { button, shiftKey } = event.evt;
  // Right button, or a Transformer handle (Konva resizes on its own).
  if (!screen || button === 2 || event.target.findAncestor('Transformer')) return null;

  const { ui, dispatch } = ctx;
  if (button === 1 || ui.tool === 'hand' || ctx.spaceHeld) {
    event.evt.preventDefault();
    return { kind: 'pan', last: screen };
  }

  const world = screenToWorld(screen, ctx.viewport.get());
  const objectId = objectIdOf(event.target);
  if (objectId && isCommentBadge(event.target)) {
    dispatch({ type: 'commentsOpened', objectId });
    return null;
  }
  if (ui.tool === 'select' || !ctx.canEdit) {
    if (!objectId) return { kind: 'marquee', origin: world, additive: shiftKey };
    dispatch({ type: 'selected', ids: nextSelection(ui.selection, objectId, shiftKey) });
    return null;
  }
  if (ui.tool === 'connector') return { kind: 'connect', origin: world, fromId: hitTest(ctx.sorted, world)?.id ?? null };
  return { kind: 'create', tool: ui.tool, origin: world };
}

function draftFor(gesture: Exclude<Gesture, { kind: 'pan' }>, world: Point, ctx: GestureContext): Draft | null {
  switch (gesture.kind) {
    case 'marquee':
      return { kind: 'marquee', rect: rectFromPoints(gesture.origin, world) };
    case 'create':
      // Notes and text are placed by a click; only shapes and frames are drawn to size.
      return isSizeable(gesture.tool) ? { kind: 'shape', tool: gesture.tool, rect: rectFromPoints(gesture.origin, world) } : null;
    case 'connect': {
      const from = gesture.fromId ? ctx.store.getSnapshot().get(gesture.fromId) : undefined;
      return { kind: 'line', start: from ? rectCenter(from) : gesture.origin, end: world };
    }
  }
}

function finishGesture(gesture: Gesture, world: Point, ctx: GestureContext): void {
  switch (gesture.kind) {
    case 'pan':
      return;
    case 'marquee':
      return finishMarquee(gesture, world, ctx);
    case 'create':
      return finishCreate(gesture, world, ctx);
    case 'connect':
      return finishConnect(gesture, world, ctx);
  }
}

function finishMarquee({ origin, additive }: { origin: Point; additive: boolean }, world: Point, ctx: GestureContext) {
  if (isClick(origin, world, ctx)) {
    if (!additive) ctx.dispatch({ type: 'selected', ids: [] });
    return;
  }
  const objects = ctx.store.getSnapshot();
  const ids = objectsInMarquee(objects.values(), rectFromPoints(origin, world), lookupIn(objects));
  ctx.dispatch({ type: 'selected', ids: additive ? [...new Set([...ctx.ui.selection, ...ids])] : ids });
}

function finishCreate({ tool, origin }: { tool: CreateTool; origin: Point }, world: Point, ctx: GestureContext) {
  const { editor, store } = ctx;
  const dragged = rectFromPoints(origin, world);
  const scale = ctx.viewport.get().scale;
  const drawn = isSizeable(tool) && dragged.w * scale > CLICK_TOLERANCE && dragged.h * scale > CLICK_TOLERANCE;
  const { w, h } = TYPE_DEFAULTS[tool];
  const rect = drawn ? dragged : { x: origin.x - w / 2, y: origin.y - h / 2, w, h };

  editor.inOneStep(() => {
    const [created] = editor.add([{ type: tool, ...rect, frameId: frameAt(store.getSnapshot().values(), { type: tool, ...rect }) }]);
    if (tool === 'frame') {
      // A frame drawn around existing objects takes them in.
      const objects = store.getSnapshot();
      editor.update(frameMembershipPatches(objects, objects.keys()));
    }
    ctx.dispatch({ type: 'created', id: created.id, edit: tool === 'sticky' || tool === 'text' });
  });
}

function finishConnect({ origin, fromId }: { origin: Point; fromId: string | null }, world: Point, ctx: GestureContext) {
  const click = isClick(origin, world, ctx);
  if (click && fromId) return; // a plain click on an object with the connector tool
  const objects = ctx.store.getSnapshot();
  const target = hitTest(ctx.sorted, world);
  const toId = target && target.id !== fromId ? target.id : null;
  const from = fromId ? objects.get(fromId) : undefined;
  const to = toId ? objects.get(toId) : undefined;
  const start = from ? rectCenter(from) : origin;
  const end = to ? rectCenter(to) : click ? { x: origin.x + TYPE_DEFAULTS.connector.w, y: origin.y } : world;

  ctx.editor.inOneStep(() => {
    const [created] = ctx.editor.add([{ type: 'connector', ...lineGeometry(start, end), from: fromId, to: toId }]);
    ctx.dispatch({ type: 'created', id: created.id, edit: false });
  });
}

function isClick(origin: Point, world: Point, ctx: GestureContext): boolean {
  return Math.hypot(world.x - origin.x, world.y - origin.y) * ctx.viewport.get().scale < CLICK_TOLERANCE;
}

function isSizeable(tool: CreateTool): boolean {
  return tool === 'rect' || tool === 'ellipse' || tool === 'frame';
}
