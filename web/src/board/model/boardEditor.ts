import { nanoid } from 'nanoid';
import * as Y from 'yjs';
import { newObject, type NewObjectInput } from './newObject';
import { applyTextChange } from './textDiff';
import type { BoardObject, ObjectPatch } from './types';
import { objectsOf, writeObject, type ObjectsMap } from './yObjects';

/** What a caller supplies to create an object; the editor fills in `createdBy` and a `z` on top of the stack. */
export type ObjectInput = Omit<NewObjectInput, 'createdBy' | 'z'>;

/** One entry of the undo stack (yjs does not export the class by name). */
type StackItem = Y.UndoManager['undoStack'][number];

const DUPLICATE_OFFSET = 24;
/** Edits closer together than this become one undo step (typing a word, a burst of arrow-key nudges). */
const CAPTURE_TIMEOUT_MS = 400;

/**
 * Every change this browser makes to the board. Each method is one `doc.transact(fn, origin)` with this
 * browser's own origin, so it syncs as one update and Ctrl+Z undoes it as one step. The undo manager tracks
 * only that origin: remote, REST and AI edits are never undone here.
 */
export class BoardEditor {
  readonly undoManager: Y.UndoManager;
  private readonly objects: ObjectsMap;
  private readonly origin = { source: 'local-browser' };
  /** The undo step of the latest `add`, while it holds nothing but that creation. */
  private lastAdded: { ids: ReadonlySet<string>; step: StackItem } | null = null;

  constructor(
    private readonly doc: Y.Doc,
    readonly userId: string,
  ) {
    this.objects = objectsOf(doc);
    this.undoManager = new Y.UndoManager(this.objects, {
      trackedOrigins: new Set([this.origin]),
      captureTimeout: CAPTURE_TIMEOUT_MS,
    });
    // Another edit merged into the creation step: taking that step back would undo more than the creation.
    this.undoManager.on('stack-item-updated', ({ stackItem }) => {
      if (stackItem === this.lastAdded?.step) this.lastAdded = null;
    });
  }

  add(inputs: readonly ObjectInput[]): BoardObject[] {
    let z = this.nextZ();
    const created = inputs.map((input) => newObject({ ...input, createdBy: this.userId, z: z++ }));
    const stepsBefore = this.undoManager.undoStack.length;
    this.transact(() => created.forEach((object) => writeObject(this.objects, object)));
    const step = this.undoManager.undoStack.at(-1);
    this.lastAdded =
      step && this.undoManager.undoStack.length > stepsBefore ? { ids: new Set(created.map((object) => object.id)), step } : null;
    return created;
  }

  /**
   * Deletes an object that ended up empty (a text box nobody typed in). If creating it is still this user's
   * latest undo step, untouched, that step is taken back instead, so Ctrl+Z never brings the empty box back.
   * Otherwise it is an ordinary delete.
   */
  discardEmpty(id: string): void {
    const last = this.lastAdded;
    this.lastAdded = null;
    const untouched =
      last !== null && last.ids.size === 1 && last.ids.has(id) && this.undoManager.undoStack.at(-1) === last.step && !this.undoManager.canRedo();
    if (untouched) {
      this.undoManager.undo();
      this.undoManager.clear(false, true);
    } else if (this.objects.has(id)) {
      this.remove([id]);
    }
  }

  /** Sets only the fields that actually changed, and stamps `updatedAt` on objects that did change. */
  update(patches: Iterable<readonly [string, ObjectPatch]>): void {
    const now = Date.now();
    this.transact(() => {
      for (const [id, patch] of patches) {
        const map = this.objects.get(id);
        if (!map) continue;
        let changed = false;
        for (const [key, value] of Object.entries(patch)) {
          if (value === undefined || map.get(key) === value) continue;
          map.set(key, value);
          changed = true;
        }
        if (changed) map.set('updatedAt', now);
      }
    });
  }

  /**
   * Deletes objects and the connectors attached to them; objects inside a deleted frame stay, outside any frame.
   * Always an undo step of its own: undo cannot bring back text that was typed in the same step as the delete.
   */
  remove(ids: Iterable<string>): void {
    this.undoManager.stopCapturing();
    const doomed = new Set(ids);
    this.transact(() => {
      this.objects.forEach((map, id) => {
        if (doomed.has(map.get('from') as string) || doomed.has(map.get('to') as string)) doomed.add(id);
      });
      this.objects.forEach((map, id) => {
        if (!doomed.has(id) && doomed.has(map.get('frameId') as string)) map.set('frameId', null);
      });
      doomed.forEach((id) => this.objects.delete(id));
    });
  }

  /** Copies objects a little down and to the right, re-linking connectors and frames that were copied too. */
  duplicate(originals: readonly BoardObject[]): BoardObject[] {
    const newIds = new Map(originals.map((o) => [o.id, nanoid()]));
    const remap = (id: string | null) => (id && newIds.get(id)) || id;
    const copies = [...originals]
      .sort((a, b) => a.z - b.z)
      .map((o) => ({
        id: newIds.get(o.id),
        type: o.type,
        x: o.x + DUPLICATE_OFFSET,
        y: o.y + DUPLICATE_OFFSET,
        w: o.w,
        h: o.h,
        text: o.text,
        fill: o.fill,
        stroke: o.stroke,
        fontSize: o.fontSize,
        frameId: remap(o.frameId),
        from: remap(o.from),
        to: remap(o.to),
      }));
    return this.add(copies);
  }

  /** Rewrites an object's text with a minimal character diff (see textDiff.ts). */
  setText(id: string, value: string): void {
    const map = this.objects.get(id);
    if (!map) return;
    this.transact(() => {
      const text = map.get('text');
      if (text instanceof Y.Text) applyTextChange(text, value);
      else map.set('text', new Y.Text(value));
    });
  }

  textOf(id: string): Y.Text | undefined {
    const text = this.objects.get(id)?.get('text');
    return text instanceof Y.Text ? text : undefined;
  }

  /**
   * Everything until `endGesture()` becomes one undo step, however long the drag or resize lasts
   * (a pause longer than the capture timeout would otherwise split it).
   */
  beginGesture(): void {
    this.undoManager.stopCapturing();
    this.undoManager.captureTimeout = Number.POSITIVE_INFINITY;
  }

  endGesture(): void {
    this.undoManager.captureTimeout = CAPTURE_TIMEOUT_MS;
    this.undoManager.stopCapturing();
  }

  /** Runs several edits as one undo step of their own. */
  inOneStep(fn: () => void): void {
    this.beginGesture();
    try {
      fn();
    } finally {
      this.endGesture();
    }
  }

  undo(): void {
    this.undoManager.undo();
  }

  redo(): void {
    this.undoManager.redo();
  }

  destroy(): void {
    this.undoManager.destroy();
  }

  private nextZ(): number {
    let max = 0;
    this.objects.forEach((map) => {
      const z = map.get('z');
      if (typeof z === 'number' && z > max) max = z;
    });
    return max + 1;
  }

  private transact(fn: () => void): void {
    this.doc.transact(fn, this.origin);
  }
}
