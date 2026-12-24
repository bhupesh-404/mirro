import { useMutation, useQueryClient } from '@tanstack/react-query';
import { FileText, Group, MessageSquareWarning, Workflow } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { aiApi } from '../../../api/endpoints';
import { ApiError, errorMessage } from '../../../api/http';
import { queryKeys } from '../../../api/queryKeys';
import type { AiJobRequest } from '../../../api/types';
import { InlineLoader } from '../../../ui/PageStatus';
import { useBoard } from '../../BoardContext';
import { useBoardObjects } from '../../hooks/useBoardObjects';
import type { BoardActions } from '../../useBoardActions';
import styles from '../Panels.module.css';
import { PanelSection, SidePanel } from '../SidePanel';
import { AiJobCard } from './AiJobCard';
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
  const { board, can, session } = useBoard();
  const queryClient = useQueryClient();
  const objects = useBoardObjects(session.store);
  const jobs = useAiJobsQuery(board.id);
  const [prompt, setPrompt] = useState('');
  const start = useMutation({
    mutationFn: (request: AiJobRequest) => aiApi.create(board.id, request),
    onSuccess: (job) => {
      onJobStarted?.(job.id);
      return queryClient.invalidateQueries({ queryKey: queryKeys.aiJobs(board.id) });
    },
  });

  const stickyIds = selection.filter((id) => objects.get(id)?.type === 'sticky');
  const disabled = !can.edit || start.isPending;

  const drawDiagram = (event: FormEvent) => {
    event.preventDefault();
    const { x, y } = actions.viewportCenter();
    start.mutate({ type: 'diagram', prompt: prompt.trim(), x: Math.round(x), y: Math.round(y) }, { onSuccess: () => setPrompt('') });
  };

  return (
    <SidePanel title="AI facilitator" onClose={onClose}>
      {!can.edit && <p className={styles.context}>Only editors can run the AI. You can follow jobs others start.</p>}
      {start.isError && <p className="alert">{startError(start.error)}</p>}

      <PanelSection title="Organise">
        <button type="button" className={styles.aiAction} disabled={disabled || stickyIds.length < 2} onClick={() => start.mutate({ type: 'cluster', objectIds: stickyIds })}>
          <Group size={18} />
          <span>
            <strong>Cluster selected notes</strong>
            <span className="muted">{stickyIds.length >= 2 ? `Group ${stickyIds.length} sticky notes into themes` : 'Select 2 or more sticky notes first'}</span>
          </span>
        </button>
        <button type="button" className={styles.aiAction} disabled={disabled} onClick={() => start.mutate({ type: 'summary' })}>
          <FileText size={18} />
          <span>
            <strong>Summarise board</strong>
            <span className="muted">Summary and action items, placed on the board</span>
          </span>
        </button>
        <button type="button" className={styles.aiAction} disabled={disabled} onClick={() => start.mutate({ type: 'critique' })}>
          <MessageSquareWarning size={18} />
          <span>
            <strong>Critique design</strong>
            <span className="muted">The AI reviews the diagram and leaves comments</span>
          </span>
        </button>
      </PanelSection>

      <PanelSection title="Text to diagram">
        <form className={styles.stack} onSubmit={drawDiagram}>
          <label htmlFor="diagram-prompt" className="sr-only">
            Describe the diagram
          </label>
          <textarea
            id="diagram-prompt"
            className="input"
            rows={3}
            placeholder="e.g. Draw the architecture of a URL shortener"
            value={prompt}
            onChange={(event) => setPrompt(event.target.value)}
            disabled={!can.edit}
          />
          <button type="submit" className="btn btn-primary" disabled={disabled || !prompt.trim()}>
            <Workflow size={16} /> Generate diagram
          </button>
        </form>
      </PanelSection>

      <PanelSection title="Jobs">
        {jobs.isPending && <InlineLoader label="Loading jobs…" />}
        {jobs.isError && <p className="alert">{errorMessage(jobs.error)}</p>}
        {jobs.isSuccess && jobs.data.length === 0 && <p className={styles.empty}>No AI jobs on this board yet.</p>}
        <ul className={styles.list}>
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
