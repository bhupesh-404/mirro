/** Board UI state that is local to this browser tab: tool, selection, text editing and the open side panel. */

export type Tool = 'select' | 'hand' | 'sticky' | 'rect' | 'ellipse' | 'text' | 'connector' | 'frame';
export type CreateTool = Extract<Tool, 'sticky' | 'rect' | 'ellipse' | 'text' | 'frame'>;
export type PanelId = 'comments' | 'history' | 'ai' | 'share';

export const TOOL_SHORTCUTS: Readonly<Record<string, Tool>> = {
  v: 'select',
  h: 'hand',
  n: 'sticky',
  r: 'rect',
  o: 'ellipse',
  t: 'text',
  l: 'connector',
  f: 'frame',
};

export interface BoardUi {
  tool: Tool;
  selection: readonly string[];
  editingId: string | null;
  panel: PanelId | null;
  /** Comment to highlight after opening the comments panel from a notification. */
  focusedCommentId: string | null;
}

export type BoardUiAction =
  | { type: 'toolChosen'; tool: Tool }
  | { type: 'selected'; ids: readonly string[] }
  | { type: 'created'; id: string; edit: boolean }
  | { type: 'editStarted'; id: string }
  | { type: 'editEnded' }
  | { type: 'panelToggled'; panel: PanelId }
  | { type: 'panelClosed' }
  | { type: 'commentsOpened'; objectId: string | null; commentId?: string }
  | { type: 'escaped' };

export const initialBoardUi: BoardUi = {
  tool: 'select',
  selection: [],
  editingId: null,
  panel: null,
  focusedCommentId: null,
};

const sameIds = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((id, i) => id === b[i]);

export function boardUiReducer(ui: BoardUi, action: BoardUiAction): BoardUi {
  switch (action.type) {
    case 'toolChosen':
      return { ...ui, tool: action.tool, editingId: null };
    case 'selected':
      if (sameIds(ui.selection, action.ids)) return ui;
      return {
        ...ui,
        selection: action.ids,
        editingId: ui.editingId && action.ids.includes(ui.editingId) ? ui.editingId : null,
      };
    case 'created':
      // After placing one object, go back to the select tool, as Miro does.
      return { ...ui, tool: 'select', selection: [action.id], editingId: action.edit ? action.id : null };
    case 'editStarted':
      return { ...ui, tool: 'select', selection: [action.id], editingId: action.id };
    case 'editEnded':
      return { ...ui, editingId: null };
    case 'panelToggled':
      return { ...ui, panel: ui.panel === action.panel ? null : action.panel };
    case 'panelClosed':
      return { ...ui, panel: null, focusedCommentId: null };
    case 'commentsOpened':
      return {
        ...ui,
        panel: 'comments',
        selection: action.objectId ? [action.objectId] : [],
        editingId: null,
        focusedCommentId: action.commentId ?? null,
      };
    case 'escaped':
      if (ui.editingId) return { ...ui, editingId: null };
      if (ui.selection.length > 0) return { ...ui, selection: [] };
      if (ui.tool !== 'select') return { ...ui, tool: 'select' };
      return { ...ui, panel: null };
  }
}

/** Selection after clicking an object: Shift toggles it; a plain click on an already selected object keeps the group (to drag it). */
export function nextSelection(selection: readonly string[], id: string, toggle: boolean): readonly string[] {
  if (toggle) return selection.includes(id) ? selection.filter((selected) => selected !== id) : [...selection, id];
  return selection.includes(id) ? selection : [id];
}
