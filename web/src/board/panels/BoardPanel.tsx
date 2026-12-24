import type { Dispatch } from 'react';
import type { BoardUi, BoardUiAction } from '../boardUi';
import type { BoardActions } from '../useBoardActions';
import { AiPanel } from './ai/AiPanel';
import { CommentsPanel } from './comments/CommentsPanel';
import { HistoryPanel } from './history/HistoryPanel';
import { SharePanel } from './share/SharePanel';

interface BoardPanelProps {
  ui: BoardUi;
  dispatch: Dispatch<BoardUiAction>;
  actions: BoardActions;
  onAiJobStarted?: (jobId: string) => void;
}

export function BoardPanel({ ui, dispatch, actions, onAiJobStarted }: BoardPanelProps) {
  const close = () => dispatch({ type: 'panelClosed' });
  switch (ui.panel) {
    case 'comments':
      return (
        <CommentsPanel
          selection={ui.selection}
          focusedCommentId={ui.focusedCommentId}
          onShowObject={(id) => actions.focusObjects([id])}
          onShowAll={() => dispatch({ type: 'selected', ids: [] })}
          onClose={close}
        />
      );
    case 'history':
      return <HistoryPanel onClose={close} />;
    case 'ai':
      return <AiPanel selection={ui.selection} actions={actions} onClose={close} onJobStarted={onAiJobStarted} />;
    case 'share':
      return <SharePanel onClose={close} />;
    case null:
      return null;
  }
}
