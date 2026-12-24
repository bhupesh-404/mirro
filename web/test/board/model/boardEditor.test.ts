import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { BoardEditor, objectsOf, readObject, type BoardObject } from '../../../src/board/model';

function snapshot(doc: Y.Doc, id: string) {
  const map = objectsOf(doc).get(id);
  return map ? readObject(id, map) : null;
}

function syncBoth(a: Y.Doc, b: Y.Doc) {
  Y.applyUpdate(b, Y.encodeStateAsUpdate(a, Y.encodeStateVector(b)));
  Y.applyUpdate(a, Y.encodeStateAsUpdate(b, Y.encodeStateVector(a)));
}

describe('BoardEditor', () => {
  it('creates objects with the user id, a Y.Text and increasing z', () => {
    const doc = new Y.Doc();
    const editor = new BoardEditor(doc, 'u1');
    const [first, second] = editor.add([{ type: 'sticky', text: 'one' }, { type: 'rect' }]);

    expect(objectsOf(doc).get(first.id)!.get('text')).toBeInstanceOf(Y.Text);
    expect(snapshot(doc, first.id)).toMatchObject({ type: 'sticky', text: 'one', createdBy: 'u1', z: 1 });
    expect(snapshot(doc, second.id)?.z).toBe(2);
    expect(editor.add([{ type: 'text' }])[0].z).toBe(3);
  });

  it('only writes fields that changed', () => {
    const doc = new Y.Doc();
    const editor = new BoardEditor(doc, 'u1');
    const [note] = editor.add([{ type: 'sticky', x: 5 }]);
    let updates = 0;
    doc.on('update', () => updates++);

    editor.update([[note.id, { x: 5 }]]);
    expect(updates).toBe(0);
    editor.update([[note.id, { x: 6, y: 7 }]]);
    expect(snapshot(doc, note.id)).toMatchObject({ x: 6, y: 7 });
  });

  it('deletes attached connectors with their object and frees objects from a deleted frame', () => {
    const doc = new Y.Doc();
    const editor = new BoardEditor(doc, 'u1');
    const [frame, a, b] = editor.add([{ type: 'frame' }, { type: 'sticky' }, { type: 'sticky' }]);
    editor.update([[b.id, { frameId: frame.id }]]);
    const [link] = editor.add([{ type: 'connector', from: a.id, to: b.id }]);

    editor.remove([a.id, frame.id]);
    expect(snapshot(doc, link.id)).toBeNull();
    expect(snapshot(doc, b.id)?.frameId).toBeNull();
  });

  it('duplicates objects with fresh ids and re-links copied connectors', () => {
    const doc = new Y.Doc();
    const editor = new BoardEditor(doc, 'u1');
    const [a, b] = editor.add([{ type: 'sticky', text: 'A', x: 0 }, { type: 'sticky' }]);
    const [link] = editor.add([{ type: 'connector', from: a.id, to: b.id }]);

    const copies = editor.duplicate([a, b, link]);
    const copiedLink = copies.find((o) => o.type === 'connector')!;
    const copiedA = copies.find((o) => o.text === 'A')!;
    expect(copies).toHaveLength(3);
    expect(copiedA.id).not.toBe(a.id);
    expect(copiedA.x).toBe(24);
    expect(copiedLink.from).toBe(copiedA.id);
    expect([a.id, b.id]).not.toContain(copiedLink.to);
  });

  it('undoes only its own changes, never a remote edit', () => {
    const mine = new Y.Doc();
    const theirs = new Y.Doc();
    const me = new BoardEditor(mine, 'me');
    const them = new BoardEditor(theirs, 'them');

    const [note] = me.add([{ type: 'sticky', x: 0 }]);
    syncBoth(mine, theirs);
    me.inOneStep(() => me.update([[note.id, { x: 100 }]]));
    them.update([[note.id, { y: 50 }]]);
    syncBoth(mine, theirs);

    me.undo();
    expect(snapshot(mine, note.id)).toMatchObject({ x: 0, y: 50 });
    me.redo();
    expect(snapshot(mine, note.id)).toMatchObject({ x: 100, y: 50 });
  });

  it('brings back the text of a note deleted right after typing', () => {
    const doc = new Y.Doc();
    const editor = new BoardEditor(doc, 'u1');
    const [note] = editor.add([{ type: 'sticky' }]);
    editor.setText(note.id, 'typed just now');
    editor.remove([note.id]);

    editor.undo();
    expect(snapshot(doc, note.id)?.text).toBe('typed just now');
  });

  it('keeps a whole gesture as one undo step, even with long pauses', async () => {
    const doc = new Y.Doc();
    const editor = new BoardEditor(doc, 'u1');
    const [note] = editor.add([{ type: 'sticky', x: 0 }]);
    editor.beginGesture();
    editor.update([[note.id, { x: 10 }]]);
    await new Promise((resolve) => setTimeout(resolve, 450));
    editor.update([[note.id, { x: 20 }]]);
    editor.endGesture();
    editor.update([[note.id, { y: 5 }]]);

    editor.undo();
    expect(snapshot(doc, note.id)).toMatchObject({ x: 20, y: 0 });
    editor.undo();
    expect(snapshot(doc, note.id)).toMatchObject({ x: 0, y: 0 });
  });

  it('keeps both users’ typing in the same note', () => {
    const a = new Y.Doc();
    const b = new Y.Doc();
    const alice = new BoardEditor(a, 'alice');
    const bob = new BoardEditor(b, 'bob');
    const [note] = alice.add([{ type: 'sticky', text: 'plan' }]);
    syncBoth(a, b);

    alice.setText(note.id, 'Q3 plan');
    bob.setText(note.id, 'plan draft');
    syncBoth(a, b);

    expect(snapshot(a, note.id)?.text).toBe('Q3 plan draft');
    expect(snapshot(b, note.id)?.text).toBe('Q3 plan draft');
  });
});

describe('BoardEditor.discardEmpty', () => {
  /** Creates one object as its own undo step, as the canvas tools do. */
  function createAlone(editor: BoardEditor, type: BoardObject['type']): BoardObject {
    let created: BoardObject[] = [];
    editor.inOneStep(() => {
      created = editor.add([{ type }]);
    });
    return created[0];
  }

  it('takes back the creation of an untouched text box, leaving no undo or redo step for it', () => {
    const doc = new Y.Doc();
    const editor = new BoardEditor(doc, 'u1');
    const [note] = editor.add([{ type: 'sticky', text: 'keep' }]);
    const box = createAlone(editor, 'text');

    editor.discardEmpty(box.id);
    expect(snapshot(doc, box.id)).toBeNull();
    expect(editor.undoManager.canRedo()).toBe(false);
    editor.undo();
    expect(snapshot(doc, note.id)).toBeNull();
    expect(snapshot(doc, box.id)).toBeNull();
  });

  it('deletes as an ordinary step when the user typed and erased', () => {
    const doc = new Y.Doc();
    const editor = new BoardEditor(doc, 'u1');
    const box = createAlone(editor, 'text');
    editor.inOneStep(() => editor.setText(box.id, 'x'));
    editor.inOneStep(() => editor.setText(box.id, ''));

    editor.discardEmpty(box.id);
    expect(snapshot(doc, box.id)).toBeNull();
    editor.undo();
    expect(snapshot(doc, box.id)).not.toBeNull();
  });

  it('never takes back a creation step that another edit was merged into', () => {
    const doc = new Y.Doc();
    const editor = new BoardEditor(doc, 'u1');
    const [other] = editor.add([{ type: 'rect', x: 0 }]);
    editor.undoManager.stopCapturing();
    const [box] = editor.add([{ type: 'text' }]);
    // Within the capture timeout, so this joins the creation's undo step.
    editor.update([[other.id, { x: 50 }]]);

    editor.discardEmpty(box.id);
    expect(snapshot(doc, box.id)).toBeNull();
    expect(snapshot(doc, other.id)?.x).toBe(50);
  });
});
