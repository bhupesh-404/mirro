import { useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router';
import { boardApi } from '../api/endpoints';
import { ApiError, errorMessage } from '../api/http';
import { queryKeys } from '../api/queryKeys';
import { useCurrentUser } from '../auth/AuthProvider';
import { FullPageLoader, FullPageMessage } from '../ui/PageStatus';
import { BoardContext, capabilitiesFor, type BoardContextValue } from './BoardContext';
import { canonicalBoardId } from './boardId';
import { BoardWorkspace } from './BoardWorkspace';
import { createNoticeStore } from './notices';
import { useBoardSession } from './sync/useBoardSession';
import { createViewportStore } from './viewportStore';

/**
 * Route component for /board/:id, /boards/:id and /b/:id. Keyed by id, so another board starts fresh.
 * The id is lower-cased first: the realtime engine only accepts lower-case board ids as document names, and the
 * same id names the API calls and this browser's IndexedDB copy.
 */
export function BoardRoute() {
  const id = canonicalBoardId(useParams().id);
  return <BoardPage key={id} boardId={id} />;
}

function BoardPage({ boardId }: { boardId: string }) {
  const { user, token } = useCurrentUser();
  const board = useQuery({ queryKey: queryKeys.board(boardId), queryFn: () => boardApi.get(boardId) });
  const session = useBoardSession(boardId, token, user.id, user.name);
  const [viewport] = useState(() => createViewportStore());
  const [notices] = useState(() => createNoticeStore());

  const context = useMemo<BoardContextValue | null>(
    () =>
      board.data && session
        ? { board: board.data, user, token, can: capabilitiesFor(board.data.role), session, viewport, notices }
        : null,
    [board.data, session, user, token, viewport, notices],
  );

  if (board.isError) return <BoardUnavailable error={board.error} />;
  if (!context) return <FullPageLoader label="Opening board…" />;
  return (
    <BoardContext value={context}>
      <BoardWorkspace />
    </BoardContext>
  );
}

function BoardUnavailable({ error }: { error: Error }) {
  const missing = error instanceof ApiError && (error.status === 403 || error.status === 404);
  return (
    <FullPageMessage
      title={missing ? 'Board not available' : 'Could not open the board'}
      description={missing ? 'This board does not exist or you do not have access. Ask the owner for a share link.' : errorMessage(error)}
      action={
        <Link to="/" className="btn btn-primary">
          Back to your boards
        </Link>
      }
    />
  );
}
