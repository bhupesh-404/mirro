import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { applyTextChange, diffText, shiftCaret } from '../../../src/board/model/textDiff';

function textDoc(initial: string) {
  const doc = new Y.Doc();
  const text = doc.getText('t');
  text.insert(0, initial);
  return { doc, text };
}

function sync(a: Y.Doc, b: Y.Doc) {
  Y.applyUpdate(b, Y.encodeStateAsUpdate(a, Y.encodeStateVector(b)));
  Y.applyUpdate(a, Y.encodeStateAsUpdate(b, Y.encodeStateVector(a)));
}

describe('diffText', () => {
  it('returns null when nothing changed', () => {
    expect(diffText('same', 'same')).toBeNull();
  });

  it('finds a typed character in the middle', () => {
    expect(diffText('helo', 'hello')).toEqual({ index: 3, deleteCount: 0, insert: 'l' });
  });

  it('finds a deletion', () => {
    expect(diffText('hello world', 'hello')).toEqual({ index: 5, deleteCount: 6, insert: '' });
  });

  it('finds a replaced selection', () => {
    expect(diffText('the cat sat', 'the dog sat')).toEqual({ index: 4, deleteCount: 3, insert: 'dog' });
  });

  it('handles repeated characters without overlapping prefix and suffix', () => {
    expect(diffText('aaa', 'aaaa')).toEqual({ index: 3, deleteCount: 0, insert: 'a' });
  });

  it('never splits an emoji', () => {
    const change = diffText('a😀b', 'a😁b');
    expect(change).toEqual({ index: 1, deleteCount: 2, insert: '😁' });
  });
});

describe('applyTextChange', () => {
  it('turns the Y.Text into the new value', () => {
    const { text } = textDoc('hello');
    applyTextChange(text, 'help me');
    expect(text.toString()).toBe('help me');
  });

  it('keeps both people’s typing when two docs edit the same text at once', () => {
    const a = textDoc('');
    const b = new Y.Doc();
    a.text.insert(0, 'Idea');
    sync(a.doc, b);

    applyTextChange(a.text, 'Big Idea');
    applyTextChange(b.getText('t'), 'Idea for Q3');
    sync(a.doc, b);

    expect(a.text.toString()).toBe('Big Idea for Q3');
    expect(b.getText('t').toString()).toBe('Big Idea for Q3');
  });

  it('merges a deletion with a concurrent insert elsewhere', () => {
    const a = textDoc('');
    const b = new Y.Doc();
    a.text.insert(0, 'one two three');
    sync(a.doc, b);

    applyTextChange(a.text, 'one three');
    applyTextChange(b.getText('t'), 'one two three four');
    sync(a.doc, b);

    expect(a.text.toString()).toBe('one three four');
    expect(b.getText('t').toString()).toBe(a.text.toString());
  });
});

describe('shiftCaret', () => {
  it('moves the caret right when text is inserted before it', () => {
    expect(shiftCaret(5, [{ retain: 2 }, { insert: 'abc' }])).toBe(8);
  });

  it('keeps the caret when text is inserted after it', () => {
    expect(shiftCaret(1, [{ retain: 2 }, { insert: 'abc' }])).toBe(1);
  });

  it('moves the caret left by the deleted characters before it', () => {
    expect(shiftCaret(6, [{ retain: 1 }, { delete: 3 }])).toBe(3);
  });

  it('moves a caret inside a deleted range to its start', () => {
    expect(shiftCaret(3, [{ retain: 2 }, { delete: 5 }])).toBe(2);
  });

  it('follows a real Y.Text event delta', () => {
    const { doc, text } = textDoc('hello world');
    let caret = 8; // between "wo" and "rld"
    text.observe((event) => {
      caret = shiftCaret(caret, event.delta);
    });
    doc.transact(() => text.insert(0, '>> '));
    expect(text.toString().slice(caret)).toBe('rld');
  });
});
