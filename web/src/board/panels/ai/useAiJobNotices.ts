import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useState } from 'react';
import { aiApi } from '../../../api/endpoints';
import { errorMessage } from '../../../api/http';
import { queryKeys } from '../../../api/queryKeys';
import { useBoard } from '../../BoardContext';
import { AI_JOB_TITLES, finishedJobsAmong } from './aiJobs';
import { useAiJobsQuery } from './useAiJobs';

/**
 * Watches the AI jobs started in this tab and, when one finishes, shows a notice: "done" with an
 * "Undo AI change" action (Ctrl+Z only undoes this user's own edits, not the AI's), or the failure.
 * Works with the AI panel closed. Returns the callback the panel calls with each new job id.
 */
export function useAiJobNotices(): (jobId: string) => void {
  const { board, can, notices } = useBoard();
  const queryClient = useQueryClient();
  const [started, setStarted] = useState<readonly string[]>([]);
  const jobs = useAiJobsQuery(board.id, started.length > 0);

  useEffect(() => {
    const finished = finishedJobsAmong(jobs.data, started);
    if (finished.length === 0) return;
    for (const job of finished) {
      const title = AI_JOB_TITLES[job.type];
      if (job.status === 'succeeded') {
        notices.show({
          tone: 'success',
          message: `${title} finished.`,
          action: can.edit
            ? {
                label: 'Undo AI change',
                run: () => {
                  aiApi
                    .undo(board.id, job.id)
                    .then(() => notices.show({ tone: 'info', message: `${title} undone.` }))
                    .catch((error: unknown) => notices.show({ tone: 'error', message: `Could not undo: ${errorMessage(error)}` }))
                    .finally(() => void queryClient.invalidateQueries({ queryKey: queryKeys.aiJobs(board.id) }));
                },
              }
            : undefined,
        });
      } else if (job.status === 'failed') {
        notices.show({ tone: 'error', message: `${title} failed: ${job.error ?? 'the AI could not finish this job.'}` });
      }
    }
    const done = new Set(finished.map((job) => job.id));
    setStarted((ids) => ids.filter((id) => !done.has(id)));
  }, [jobs.data, started, notices, can.edit, board.id, queryClient]);

  return useCallback((jobId: string) => setStarted((ids) => (ids.includes(jobId) ? ids : [...ids, jobId])), []);
}
