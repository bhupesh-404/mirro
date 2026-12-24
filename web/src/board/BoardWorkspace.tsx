import { useQueryClient } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import { useEffect, useMemo, useReducer, useRef } from 'react';
import { useSearchParams } from 'react-router';
import { queryKeys } from '../api/queryKeys';
import styles from './Board.module.css';
import { useBoard } from './BoardContext';
import { boardUiReducer, initialBoardUi, type BoardUi, type BoardUiAction } from './boardUi';
import { BoardCanvas } from './canvas/BoardCanvas';
import { useSelectionBroadcast } from './canvas/useCursorBroadcast';
import chrome from './chrome/Chrome.module.css';
import { Notices } from './chrome/Notices';
import { SelectionBar } from './chrome/SelectionBar';
import { Toolbar } from './chrome/Toolbar';
import { TopBar } from './chrome/TopBar';
import { ZoomControls } from './chrome/ZoomControls';
import { useWindowSize } from './hooks/useWindowSize';
import { useAiJobNotices } from './panels/ai/useAiJobNotices';
import { BoardPanel } from './panels/BoardPanel';
import { commentCountsByObject, threadRootOf } from './panels/comments/threads';
import { useCommentsQuery } from './panels/comments/useComments';
import type { SessionStatus } from './sync/BoardSession';
import { useSessionStatus } from './sync/useBoardSession';
import { useBoardActions, type BoardActions } from './useBoardActions';
import { useBoardEvents } from './useBoardEvents';
import { useBoardShortcuts } from './useBoardShortcuts';

/** The open board: canvas plus the floating chrome around it. Owns this tab's UI state. */
export function BoardWorkspace() {
  const { board, token, session, can } = useBoard();
  const [ui, dispatch] = useReducer(boardUiReducer, initialBoardUi);
  const size = useWindowSize();
  const status = useSessionStatus(session);
  const actions = useBoardActions(ui, dispatch, size);
  const comments = useCommentsQuery(board.id);
  const commentCounts = useMemo(() => commentCountsByObject(comments.data ?? []), [comments.data]);

  const onAiJobStarted = useAiJobNotices();

  useBoardEvents(board.id, token);
  useBoardShortcuts(actions, dispatch, can.edit);
  useSelectionBroadcast(session.awareness, ui.selection);
  useInitialFit(status, actions);
  useCommentLink(status.loaded, dispatch, actions);
  useRoleRefresh(status.accessEpoch, ui, dispatch);

  return (
    <div className={styles.board}>
      <BoardCanvas ui={ui} dispatch={dispatch} size={size} commentCounts={commentCounts} />
      {!status.loaded && (
        <div className={chrome.loading} role="status">
          <Loader2 className="spin" size={28} color="var(--primary)" />
          Loading board…
        </div>
      )}
      <TopBar panel={ui.panel} connection={status.connection} dispatch={dispatch} />
      <Toolbar tool={ui.tool} dispatch={dispatch} actions={actions} />
      <ZoomControls actions={actions} />
      {ui.selection.length > 0 && <SelectionBar selection={ui.selection} dispatch={dispatch} actions={actions} />}
      <BoardPanel ui={ui} dispatch={dispatch} actions={actions} onAiJobStarted={onAiJobStarted} />
      <Notices />
    </div>
  );
}

/**
 * Keeps this tab's role current. When the realtime connection reports that access may have changed (the engine
 * closed it with "access changed", or it authenticated again after a reconnect), the board and everything under
 * it is refetched: the role switches the toolbars, and a revoked board shows "not available". When the role no
 * longer allows editing, a creation tool or an open text editor is put away.
 */
function useRoleRefresh(accessEpoch: number, ui: BoardUi, dispatch: (action: BoardUiAction) => void) {
  const { board, can } = useBoard();
  const queryClient = useQueryClient();

  useEffect(() => {
    if (accessEpoch > 0) void queryClient.invalidateQueries({ queryKey: queryKeys.board(board.id) });
  }, [accessEpoch, board.id, queryClient]);

  const editing = ui.editingId !== null || (ui.tool !== 'select' && ui.tool !== 'hand');
  useEffect(() => {
    if (!can.edit && editing) dispatch({ type: 'toolChosen', tool: 'select' });
  }, [can.edit, editing, dispatch]);
}

/**
 * Frames the content once when the board first has it: from the local copy if it has objects, otherwise after
 * the first server sync (a board filled through the REST API is fully in view on first open).
 */
function useInitialFit(status: SessionStatus, actions: BoardActions) {
  const { session } = useBoard();
  const fitted = useRef(false);
  useEffect(() => {
    if (fitted.current) return;
    session.store.flush();
    const hasObjects = session.store.getSnapshot().size > 0;
    if (!status.synced && !(status.loaded && hasObjects)) return;
    fitted.current = true;
    if (hasObjects) actions.fitToContent();
  }, [status, actions, session]);
}

/** `?comment=<id>` (from a notification) opens that comment's thread and shows its object. */
function useCommentLink(loaded: boolean, dispatch: (action: BoardUiAction) => void, actions: BoardActions) {
  const { board } = useBoard();
  const [params, setParams] = useSearchParams();
  const commentId = params.get('comment');
  const comments = useCommentsQuery(board.id);

  useEffect(() => {
    if (!commentId || !loaded || !comments.data) return;
    const root = threadRootOf(comments.data, commentId);
    if (root?.objectId) actions.focusObjects([root.objectId]);
    dispatch({ type: 'commentsOpened', objectId: root?.objectId ?? null, commentId });
    setParams(
      (current) => {
        current.delete('comment');
        return current;
      },
      { replace: true },
    );
  }, [commentId, loaded, comments.data, actions, dispatch, setParams]);
}
