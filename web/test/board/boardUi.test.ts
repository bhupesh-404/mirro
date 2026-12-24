import { describe, expect, it } from 'vitest';
import { boardUiReducer, initialBoardUi, nextSelection, type BoardUi } from '../../src/board/boardUi';

const editing: BoardUi = { ...initialBoardUi, selection: ['a'], editingId: 'a' };

describe('boardUiReducer', () => {
  it('returns to the select tool and selects a new object, editing notes straight away', () => {
    const next = boardUiReducer({ ...initialBoardUi, tool: 'sticky' }, { type: 'created', id: 'n1', edit: true });
    expect(next).toMatchObject({ tool: 'select', selection: ['n1'], editingId: 'n1' });
  });

  it('stops editing when the edited object is deselected', () => {
    expect(boardUiReducer(editing, { type: 'selected', ids: ['b'] }).editingId).toBeNull();
    expect(boardUiReducer(editing, { type: 'selected', ids: ['a', 'b'] }).editingId).toBe('a');
  });

  it('keeps the same state object when the selection did not change', () => {
    expect(boardUiReducer(editing, { type: 'selected', ids: ['a'] })).toBe(editing);
  });

  it('toggles one side panel at a time', () => {
    const ai = boardUiReducer(initialBoardUi, { type: 'panelToggled', panel: 'ai' });
    expect(ai.panel).toBe('ai');
    expect(boardUiReducer(ai, { type: 'panelToggled', panel: 'history' }).panel).toBe('history');
    expect(boardUiReducer(ai, { type: 'panelToggled', panel: 'ai' }).panel).toBeNull();
  });

  it('opens comments on an object from a notification', () => {
    const next = boardUiReducer(initialBoardUi, { type: 'commentsOpened', objectId: 'o1', commentId: 'c1' });
    expect(next).toMatchObject({ panel: 'comments', selection: ['o1'], focusedCommentId: 'c1' });
  });

  it('unwinds one step per Escape: editing, selection, tool, panel', () => {
    let ui: BoardUi = { ...editing, tool: 'select', panel: 'ai' };
    ui = boardUiReducer(ui, { type: 'escaped' });
    expect(ui).toMatchObject({ editingId: null, selection: ['a'] });
    ui = boardUiReducer(ui, { type: 'escaped' });
    expect(ui.selection).toEqual([]);
    ui = boardUiReducer({ ...ui, tool: 'rect' }, { type: 'escaped' });
    expect(ui.tool).toBe('select');
    expect(boardUiReducer(ui, { type: 'escaped' }).panel).toBeNull();
  });
});

describe('nextSelection', () => {
  it('selects only the clicked object', () => {
    expect(nextSelection(['a', 'b'], 'c', false)).toEqual(['c']);
  });

  it('keeps a multi-selection when clicking one of its objects, so it can be dragged together', () => {
    const selection = ['a', 'b'];
    expect(nextSelection(selection, 'a', false)).toBe(selection);
  });

  it('toggles with Shift', () => {
    expect(nextSelection(['a', 'b'], 'a', true)).toEqual(['b']);
    expect(nextSelection(['a'], 'b', true)).toEqual(['a', 'b']);
  });
});
