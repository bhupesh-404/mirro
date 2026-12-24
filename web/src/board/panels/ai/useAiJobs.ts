import { useQuery } from '@tanstack/react-query';
import { aiApi } from '../../../api/endpoints';
import { queryKeys } from '../../../api/queryKeys';
import { aiJobsPollInterval } from './aiJobs';

/**
 * The board's AI jobs. Live `ai_job` events update this list (see useBoardEvents); while a job is queued or
 * running it is also refetched every few seconds, so progress keeps moving even if the event stream is down.
 */
export function useAiJobsQuery(boardId: string, enabled = true) {
  return useQuery({
    queryKey: queryKeys.aiJobs(boardId),
    queryFn: () => aiApi.list(boardId),
    enabled,
    refetchInterval: (query) => aiJobsPollInterval(query.state.data),
  });
}
