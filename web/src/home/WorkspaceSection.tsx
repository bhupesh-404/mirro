import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router';
import { workspaceApi } from '../api/endpoints';
import { errorMessage } from '../api/http';
import { queryKeys } from '../api/queryKeys';
import type { Workspace } from '../api/types';
import { ROLE_LABELS } from '../ui/format';
import { InlineLoader } from '../ui/PageStatus';
import { BoardGrid } from './BoardGrid';
import styles from './Home.module.css';
import { InlineCreate } from './InlineCreate';

export function WorkspaceSection({ workspace }: { workspace: Workspace }) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const boards = useQuery({ queryKey: queryKeys.workspaceBoards(workspace.id), queryFn: () => workspaceApi.boards(workspace.id) });
  const createBoard = useMutation({
    mutationFn: (title: string) => workspaceApi.createBoard(workspace.id, title),
    onSuccess: (board) => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.workspaceBoards(workspace.id) });
      void navigate(`/board/${board.id}`);
    },
  });
  const canCreate = workspace.role === 'owner' || workspace.role === 'editor';

  return (
    <section className={styles.section}>
      <div className={styles.sectionHeader}>
        <h2>{workspace.name}</h2>
        <span className="badge">{ROLE_LABELS[workspace.role]}</span>
        <span className={styles.spacer} />
        {canCreate && (
          <InlineCreate
            id={`new-board-${workspace.id}`}
            buttonLabel="New board"
            placeholder="Board name"
            pending={createBoard.isPending}
            error={createBoard.error ? errorMessage(createBoard.error) : undefined}
            onCreate={(title) => createBoard.mutateAsync(title)}
          />
        )}
      </div>
      {boards.isPending && <InlineLoader label="Loading boards…" />}
      {boards.isError && <p className="alert">{errorMessage(boards.error)}</p>}
      {boards.isSuccess && boards.data.length === 0 && (
        <p className={styles.empty}>No boards here yet.{canCreate && ' Create one to start collaborating.'}</p>
      )}
      {boards.data && boards.data.length > 0 && <BoardGrid boards={boards.data} />}
    </section>
  );
}
