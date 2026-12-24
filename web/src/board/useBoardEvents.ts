import { useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '../api/queryKeys';
import type { AiJob, AiJobEvent } from '../api/types';
import { streamUrl, useEventStream } from '../api/useEventStream';
import { isFinished, mergeAiJobEvent } from './panels/ai/aiJobs';

/**
 * The board's live event stream (contract 5.7) keeps comments, versions and AI jobs fresh without polling.
 * Whenever the stream (re)opens, or the API says it restarted its own feed (`resync`), everything the stream
 * covers is refetched, because events sent while it was down are lost.
 */
export function useBoardEvents(boardId: string, token: string) {
  const queryClient = useQueryClient();
  const refetch = (queryKey: readonly unknown[]) => queryClient.invalidateQueries({ queryKey });

  useEventStream(
    streamUrl(`/boards/${boardId}/events`, token),
    {
      comment: () => refetch(queryKeys.comments(boardId)),
      version: () => refetch(queryKeys.versions(boardId)),
      // The board stream also carries this user's own notifications, so the bell needs no stream of its own.
      notification: () => refetch(queryKeys.notifications),
      ai_job: (data) => {
        const key = queryKeys.aiJobs(boardId);
        const event = data as AiJobEvent | undefined;
        const merged = event?.jobId ? mergeAiJobEvent(queryClient.getQueryData<AiJob[]>(key), event) : null;
        if (merged) queryClient.setQueryData(key, merged);
        // A finished job has a result (or error) that the event does not carry.
        if (!merged || !event || isFinished(event.status)) void refetch(key);
      },
    },
    () => {
      void refetch(queryKeys.comments(boardId));
      void refetch(queryKeys.versions(boardId));
      void refetch(queryKeys.aiJobs(boardId));
      void refetch(queryKeys.notifications);
    },
  );
}
