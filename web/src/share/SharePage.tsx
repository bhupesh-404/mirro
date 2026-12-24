import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useParams } from 'react-router';
import { shareApi } from '../api/endpoints';
import { ApiError, errorMessage } from '../api/http';
import { queryKeys } from '../api/queryKeys';
import { ROLE_LABELS } from '../ui/format';
import { FullPageLoader, FullPageMessage } from '../ui/PageStatus';

/** /share/:token — shows what the link grants, then accepts it and opens the board. */
export function SharePage() {
  const { token = '' } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const info = useQuery({ queryKey: queryKeys.shareInfo(token), queryFn: () => shareApi.info(token), retry: false });
  const accept = useMutation({
    mutationFn: () => shareApi.accept(token),
    onSuccess: ({ boardId }) => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.sharedBoards });
      void navigate(`/board/${boardId}`, { replace: true });
    },
  });

  if (info.isPending) return <FullPageLoader label="Checking the invitation…" />;
  if (info.isError) {
    const invalid = info.error instanceof ApiError && info.error.status === 404;
    return (
      <FullPageMessage
        title={invalid ? 'This link no longer works' : 'Could not open the invitation'}
        description={invalid ? 'The share link is invalid or was revoked. Ask the board owner for a new one.' : errorMessage(info.error)}
        action={
          <Link to="/" className="btn btn-primary">
            Go to your boards
          </Link>
        }
      />
    );
  }

  return (
    <FullPageMessage
      title={`Join “${info.data.boardTitle}”`}
      description={`You have been invited as ${ROLE_LABELS[info.data.role].toLowerCase()}.`}
      action={
        <>
          {accept.isError && <p className="alert">{errorMessage(accept.error)}</p>}
          <button type="button" className="btn btn-primary" disabled={accept.isPending} onClick={() => accept.mutate()}>
            {accept.isPending ? 'Joining…' : 'Accept and open board'}
          </button>
        </>
      }
    />
  );
}
