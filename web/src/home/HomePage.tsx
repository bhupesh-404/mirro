import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { boardApi } from '../api/boards';
import { errorMessage } from '../api/http';
import { queryKeys } from '../api/queryKeys';
import { workspaceApi } from '../api/workspaces';
import { useCurrentUser } from '../auth/AuthProvider';
import { InlineLoader } from '../ui/PageStatus';
import { AppHeader } from './AppHeader';
import { BoardGrid } from './BoardGrid';
import styles from './Home.module.css';
import { InlineCreate } from './InlineCreate';
import { WorkspaceSection } from './WorkspaceSection';

export function HomePage() {
  const { user } = useCurrentUser();
  const queryClient = useQueryClient();
  const workspaces = useQuery({ queryKey: queryKeys.workspaces, queryFn: workspaceApi.list });
  const shared = useQuery({ queryKey: queryKeys.sharedBoards, queryFn: boardApi.shared });
  const createWorkspace = useMutation({
    mutationFn: workspaceApi.create,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.workspaces }),
  });

  return (
    <div className={styles.page}>
      <AppHeader />
      <main className={styles.main}>
        <div className={styles.pageHeader}>
          <div>
            <h1>Hi {user.name.split(' ')[0]}</h1>
            <p className="muted">Your workspaces and the boards shared with you.</p>
          </div>
          <InlineCreate
            id="new-workspace"
            buttonLabel="New workspace"
            placeholder="Workspace name"
            pending={createWorkspace.isPending}
            error={createWorkspace.error ? errorMessage(createWorkspace.error) : undefined}
            onCreate={(name) => createWorkspace.mutateAsync(name)}
          />
        </div>

        {workspaces.isPending && <InlineLoader label="Loading workspaces…" />}
        {workspaces.isError && <p className="alert">{errorMessage(workspaces.error)}</p>}
        {workspaces.isSuccess && workspaces.data.length === 0 && (
          <p className={styles.empty}>You are not in any workspace yet. Create one to add boards.</p>
        )}
        {workspaces.data?.map((workspace) => (
          <WorkspaceSection key={workspace.id} workspace={workspace} />
        ))}

        {shared.data && shared.data.length > 0 && (
          <section className={styles.section}>
            <div className={styles.sectionHeader}>
              <h2>Shared with me</h2>
            </div>
            <BoardGrid boards={shared.data} />
          </section>
        )}
      </main>
    </div>
  );
}
