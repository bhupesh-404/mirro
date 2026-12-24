import { useEffect, type Dispatch } from 'react';
import { TOOL_SHORTCUTS, type BoardUiAction, type Tool } from './boardUi';
import { isTypingTarget } from './hooks/isTypingTarget';
import type { BoardActions } from './useBoardActions';

const NUDGE = 1;
const NUDGE_LARGE = 10;
const ARROWS: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};
const READ_ONLY_TOOLS: readonly Tool[] = ['select', 'hand'];

/** Board keyboard shortcuts. Ignored while typing in a field, so text editing keeps its own keys. */
export function useBoardShortcuts(actions: BoardActions, dispatch: Dispatch<BoardUiAction>, canEdit: boolean) {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (isTypingTarget(event.target) || event.altKey) return;
      const mod = event.ctrlKey || event.metaKey;
      const key = event.key.toLowerCase();
      const run = (action: () => void) => {
        event.preventDefault();
        action();
      };

      if (key === 'escape') return run(() => dispatch({ type: 'escaped' }));
      if (event.shiftKey && event.code === 'Digit1') return run(actions.fitToContent);
      if (mod) {
        if (!canEdit) return;
        if (key === 'z') return run(event.shiftKey ? actions.redo : actions.undo);
        if (key === 'y') return run(actions.redo);
        if (key === 'd') return run(actions.duplicateSelection);
        if (key === 'a') return run(actions.selectAll);
        return;
      }

      const tool = TOOL_SHORTCUTS[key];
      if (tool && (canEdit || READ_ONLY_TOOLS.includes(tool))) return run(() => dispatch({ type: 'toolChosen', tool }));
      if (!canEdit) return;
      if (key === 'delete' || key === 'backspace') return run(actions.deleteSelection);
      const arrow = ARROWS[event.key];
      if (arrow) {
        const step = event.shiftKey ? NUDGE_LARGE : NUDGE;
        run(() => actions.nudgeSelection(arrow[0] * step, arrow[1] * step));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [actions, dispatch, canEdit]);
}
