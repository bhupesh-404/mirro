import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { boardApi, commentApi } from '../../../api/endpoints';
import { queryKeys } from '../../../api/queryKeys';
import type { NewComment } from '../../../api/types';

/** The board's comments; kept fresh by the `comment` events of the board stream (see useBoardEvents). */
export function useCommentsQuery(boardId: string) {
  return useQuery({ queryKey: queryKeys.comments(boardId), queryFn: () => commentApi.list(boardId) });
}

export function useMembersQuery(boardId: string) {
  return useQuery({ queryKey: queryKeys.members(boardId), queryFn: () => boardApi.members(boardId) });
}

export function useCommentMutations(boardId: string) {
  const queryClient = useQueryClient();
  const onSuccess = () => queryClient.invalidateQueries({ queryKey: queryKeys.comments(boardId) });
  return {
    create: useMutation({ mutationFn: (comment: NewComment) => commentApi.create(boardId, comment), onSuccess }),
    setResolved: useMutation({
      mutationFn: ({ id, resolved }: { id: string; resolved: boolean }) => commentApi.setResolved(boardId, id, resolved),
      onSuccess,
    }),
    remove: useMutation({ mutationFn: (id: string) => commentApi.remove(boardId, id), onSuccess }),
  };
}
