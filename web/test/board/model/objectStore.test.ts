import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { BoardEditor } from '../../../src/board/model/boardEditor';
import { ObjectStore, applyObjectChanges, changedObjectIds } from '../../../src/board/model/objectStore';
import { makeObject } from './testObjects';
import { objectsOf, writeObject } from '../../../src/board/model/yObjects';

/** A scheduler the test flushes by hand, standing in for requestAnimationFrame. */
function manualScheduler() {
  let queued: (() => void) | null = null;
  return {
    schedule: (fn: () => void) => {
      queued = fn;
      return () => {
        queued = null;
      };
    },
    flush: () => queued?.(),
  };
}

function remoteUpdate(from: Y.Doc, to: Y.Doc) {
  Y.applyUpdate(to, Y.encodeStateAsUpdate(from, Y.encodeStateVector(to)));
}

describe('changedObjectIds', () => {
  it('reports added, edited (map or text) and deleted objects', () => {
    const doc = new Y.Doc();
    const objects = objectsOf(doc);
    writeObject(objects, makeObject({ id: 'a', type: 'sticky' }));
    writeObject(objects, makeObject({ id: 'b', type: 'sticky' }));

    const seen: string[][] = [];
    objects.observeDeep((events) => seen.push([...changedObjectIds(events)].sort()));

    doc.transact(() => {
      objects.get('a')!.set('x', 10);
      (objects.get('b')!.get('text') as Y.Text).insert(0, 'hi');
    });
    doc.transact(() => objects.delete('a'));
    writeObject(objects, makeObject({ id: 'c', type: 'rect' }));

    expect(seen).toEqual([['a', 'b'], ['a'], ['c']]);
  });
});

describe('applyObjectChanges', () => {
  it('replaces changed objects, drops deleted ones and keeps the rest by identity', () => {
    const a = makeObject({ id: 'a', type: 'sticky' });
    const b = makeObject({ id: 'b', type: 'sticky' });
    const movedA = { ...a, x: 99 };
    const next = applyObjectChanges(new Map([['a', a], ['b', b]]), ['a', 'gone'], (id) => (id === 'a' ? movedA : null));
    expect(next.get('a')).toBe(movedA);
    expect(next.get('b')).toBe(b);
    expect(next.has('gone')).toBe(false);
  });
});

describe('ObjectStore', () => {
  it('reads existing objects on start and applies local edits at once', () => {
    const doc = new Y.Doc();
    writeObject(objectsOf(doc), makeObject({ id: 'a', type: 'sticky', text: 'hello' }));
    const store = new ObjectStore(objectsOf(doc), manualScheduler().schedule);
    expect(store.getSnapshot().get('a')?.text).toBe('hello');

    const editor = new BoardEditor(doc, 'u1');
    editor.setText('a', 'hello world');
    expect(store.getSnapshot().get('a')?.text).toBe('hello world');
  });

  it('batches remote changes until the next frame and keeps untouched objects identical', () => {
    const local = new Y.Doc();
    const remote = new Y.Doc();
    writeObject(objectsOf(remote), makeObject({ id: 'a', type: 'sticky' }));
    writeObject(objectsOf(remote), makeObject({ id: 'b', type: 'rect' }));
    remoteUpdate(remote, local);

    const scheduler = manualScheduler();
    const store = new ObjectStore(objectsOf(local), scheduler.schedule);
    const before = store.getSnapshot();
    let notified = 0;
    store.subscribe(() => notified++);

    new BoardEditor(remote, 'u2').update([['a', { x: 300 }]]);
    remoteUpdate(remote, local);
    expect(store.getSnapshot()).toBe(before);

    scheduler.flush();
    const after = store.getSnapshot();
    expect(notified).toBe(1);
    expect(after.get('a')?.x).toBe(300);
    expect(after.get('b')).toBe(before.get('b'));
  });
});
