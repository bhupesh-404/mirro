import { useMutation, useQueryClient } from '@tanstack/react-query';
import { aiApi, ApiError, errorMessage, queryKeys, type AiJobRequest } from '../../../api';
import { InlineLoader } from '../../../ui';
import { useBoard } from '../../BoardContext';
import type { BoardActions } from '../../useBoardActions';
import shared from '../Panels.module.css';
import { PanelSection, SidePanel } from '../SidePanel';
import { AiJobCard } from './AiJobCard';
import { AI_SECTIONS } from './features';
import { useAiJobsQuery } from './useAiJobs';

interface AiPanelProps {
  selection: readonly string[];
  actions: BoardActions;
  onClose: () => void;
  /** Called with the id of each job started here, so a notice can offer "Undo AI change" when it finishes. */
  onJobStarted?: (jobId: string) => void;
}

/**
 * AI facilitator. Jobs run in the background worker; progress arrives through `ai_job` events on the board
 * stream (with a polling fallback), and results land on the board as one normal CRDT edit that any editor can undo.
 */
export function AiPanel({ selection, actions, onClose, onJobStarted }: AiPanelProps) {
  const { board, can } = useBoard();
  const queryClient = useQueryClient();
  const jobs = useAiJobsQuery(board.id);
  const start = useMutation({
    mutationFn: (request: AiJobRequest) => aiApi.create(board.id, request),
    onSuccess: (job) => {
      onJobStarted?.(job.id);
      return queryClient.invalidateQueries({ queryKey: queryKeys.aiJobs(board.id) });
    },
  });

  return (
    <SidePanel title="AI facilitator" onClose={onClose}>
      {!can.edit && <p className={shared.context}>Only editors can run the AI. You can follow jobs others start.</p>}
      {start.isError && <p className="alert">{startError(start.error)}</p>}

      {AI_SECTIONS.map(({ title, features }) => (
        <PanelSection key={title} title={title}>
          {features.map(({ title: name, Start }) => (
            <Start
              key={name}
              disabled={!can.edit || start.isPending}
              selection={selection}
              actions={actions}
              start={(request, onStarted) => start.mutate(request, { onSuccess: onStarted })}
            />
          ))}
        </PanelSection>
      ))}

      <PanelSection title="Jobs">
        {jobs.isPending && <InlineLoader label="Loading jobs…" />}
        {jobs.isError && <p className="alert">{errorMessage(jobs.error)}</p>}
        {jobs.isSuccess && jobs.data.length === 0 && <p className={shared.empty}>No AI jobs on this board yet.</p>}
        <ul className={shared.list}>
          {jobs.data?.map((job) => (
            <AiJobCard key={job.id} job={job} onShow={actions.focusObjects} />
          ))}
        </ul>
      </PanelSection>
    </SidePanel>
  );
}

function startError(error: unknown): string {
  if (error instanceof ApiError && error.status === 429) {
    return 'You have reached the AI limit for now. Please wait a minute and try again.';
  }
  return errorMessage(error);
}
