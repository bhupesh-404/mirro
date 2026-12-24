import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Undo2 } from 'lucide-react';
import { aiApi, errorMessage, queryKeys, type AiJob, type AiJobStatus } from '../../../api';
import { timeAgo } from '../../../ui';
import { useBoard } from '../../BoardContext';
import shared from '../Panels.module.css';
import styles from './Ai.module.css';
import { aiFeature, aiJobTitle } from './features';

const STATUS: Record<AiJobStatus, { label: string; tone: string }> = {
  queued: { label: 'Queued', tone: '' },
  running: { label: 'Running', tone: 'badge-primary' },
  succeeded: { label: 'Done', tone: 'badge-success' },
  failed: { label: 'Failed', tone: 'badge-danger' },
  undone: { label: 'Undone', tone: 'badge-warning' },
};

interface AiJobCardProps {
  job: AiJob;
  onShow: (ids: string[]) => void;
}

/** One AI job: live progress while it runs, then its result and an "Undo AI change" button. */
export function AiJobCard({ job, onShow }: AiJobCardProps) {
  const { board, can } = useBoard();
  const queryClient = useQueryClient();
  const undo = useMutation({
    mutationFn: () => aiApi.undo(board.id, job.id),
    onSettled: () => queryClient.invalidateQueries({ queryKey: queryKeys.aiJobs(board.id) }),
  });
  const status = STATUS[job.status];
  const Result = aiFeature(job.type)?.Result;
  const active = job.status === 'queued' || job.status === 'running';
  const placed = [...(job.result?.frameIds ?? []), ...(job.result?.frameId ? [job.result.frameId] : [])];

  return (
    <li className={shared.card}>
      <div className={shared.cardHeader}>
        <strong>{aiJobTitle(job.type)}</strong>
        <span className={`badge ${status.tone}`}>{status.label}</span>
      </div>
      <p className="muted">
        {job.userName} · {timeAgo(job.createdAt)}
      </p>

      {active && (
        <div className={styles.progress} role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={job.progress} aria-label={job.stage ?? status.label}>
          <div className={styles.track}>
            <div className={styles.progressBar} style={{ width: `${Math.max(job.progress, 4)}%` }} />
          </div>
          <span className={styles.stage}>{job.stage ?? 'Waiting for the AI worker…'}</span>
        </div>
      )}
      {job.status === 'failed' && <p className="alert">{job.error ?? 'The AI could not finish this job.'}</p>}
      {job.status === 'succeeded' && job.result && Result && <Result result={job.result} />}

      {job.status === 'succeeded' && (placed.length > 0 || can.edit) && (
        <div className={shared.row}>
          {placed.length > 0 && (
            <button type="button" className="btn btn-sm" onClick={() => onShow(placed)}>
              Show on board
            </button>
          )}
          {can.edit && (
            <button type="button" className="btn btn-sm" disabled={undo.isPending} onClick={() => undo.mutate()}>
              <Undo2 size={14} /> Undo AI change
            </button>
          )}
        </div>
      )}
      {undo.isError && <p className="alert">{errorMessage(undo.error)}</p>}
    </li>
  );
}
