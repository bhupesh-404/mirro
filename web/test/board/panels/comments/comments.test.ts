import { describe, expect, it } from 'vitest';
import type { Comment } from '../../../../src/api';
import { activeMention, insertMention, mentionedUserIds, splitMentions } from '../../../../src/board/panels/comments/mentions';
import { allThreads, commentCountsByObject, threadRootOf, threadsFor } from '../../../../src/board/panels/comments/threads';

function comment(id: string, fields: Partial<Comment> = {}): Comment {
  return { id, objectId: null, parentId: null, authorId: 'u1', authorName: 'Ada', body: id, mentions: [], resolved: false, createdAt: 0, ...fields };
}

const comments = [
  comment('t1', { objectId: 'note' }),
  comment('t2', { objectId: 'note', resolved: true }),
  comment('board'),
  comment('r1', { parentId: 't1', objectId: 'note' }),
  comment('r2', { parentId: 't2', objectId: 'note' }),
];

describe('threads', () => {
  it('groups replies under their thread, per object', () => {
    const threads = threadsFor(comments, 'note');
    expect(threads.map((t) => [t.root.id, t.replies.map((r) => r.id)])).toEqual([
      ['t1', ['r1']],
      ['t2', ['r2']],
    ]);
  });

  it('lists every thread on the board, whatever it is on', () => {
    expect(allThreads(comments).map((t) => [t.root.id, t.replies.length])).toEqual([
      ['t1', 1],
      ['t2', 1],
      ['board', 0],
    ]);
  });

  it('finds the thread root of a reply', () => {
    expect(threadRootOf(comments, 'r1')?.id).toBe('t1');
    expect(threadRootOf(comments, 't1')?.id).toBe('t1');
    expect(threadRootOf(comments, 'missing')).toBeUndefined();
  });

  it('counts comments of open threads on each object', () => {
    expect(commentCountsByObject(comments)).toEqual(new Map([['note', 2]]));
  });
});

describe('mentions', () => {
  const people = [
    { userId: 'a', name: 'Ann' },
    { userId: 'b', name: 'Anna Lee' },
  ];

  it('finds the mention being typed at the caret', () => {
    expect(activeMention('hello @An', 9)).toEqual({ start: 6, query: 'An' });
    expect(activeMention('@', 1)).toEqual({ start: 0, query: '' });
    expect(activeMention('mail@example', 12)).toBeNull();
  });

  it('keeps going over spaces, so a full name can be typed', () => {
    expect(activeMention('ask @Anna Le', 12)).toEqual({ start: 4, query: 'Anna Le' });
    expect(activeMention('at @ 5', 6)).toBeNull();
    expect(activeMention('@Ann\nnext line', 14)).toBeNull();
  });

  it('inserts the chosen name and moves the caret after it', () => {
    const text = 'ping @an please';
    expect(insertMention(text, { start: 5, query: 'an' }, 'Anna Lee')).toEqual({ text: 'ping @Anna Lee  please', caret: 15 });
  });

  it('collects mentioned people by whole name', () => {
    expect(mentionedUserIds('thanks @Anna Lee!', people)).toEqual(['b']);
    expect(mentionedUserIds('@Ann and @Anna Lee', people)).toEqual(['a', 'b']);
    expect(mentionedUserIds('no mentions', people)).toEqual([]);
  });

  it('splits a body into text and mentions', () => {
    expect(splitMentions('hi @Ann, see this', ['Ann'])).toEqual([
      { text: 'hi ', mention: false },
      { text: '@Ann', mention: true },
      { text: ', see this', mention: false },
    ]);
  });
});
