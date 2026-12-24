import type { AiJob, AiJobEvent, AiJobStatus, AiJobType } from '../../../api/types';

export const AI_JOB_TITLES: Record<AiJobType, string> = {
  cluster: 'Cluster sticky notes',
  diagram: 'Text to diagram',
  summary: 'Board summary',
  critique: 'Design critique',
};

export function isFinished(status: AiJobStatus): boolean {
  return status === 'succeeded' || status === 'failed' || status === 'undone';
}

/** How often the job list is refetched while a job is queued or running, in case live events are missed. */
export const AI_JOB_POLL_MS = 5_000;

export function hasActiveJob(jobs: readonly AiJob[] | undefined): boolean {
  return !!jobs?.some((job) => !isFinished(job.status));
}

/** `refetchInterval` for the job list: poll only while something is still queued or running. */
export function aiJobsPollInterval(jobs: readonly AiJob[] | undefined): number | false {
  return hasActiveJob(jobs) ? AI_JOB_POLL_MS : false;
}

/** Jobs started in this tab that have now finished, in list order. */
export function finishedJobsAmong(jobs: readonly AiJob[] | undefined, startedIds: readonly string[]): AiJob[] {
  if (!jobs || startedIds.length === 0) return [];
  const started = new Set(startedIds);
  return jobs.filter((job) => started.has(job.id) && isFinished(job.status));
}

/**
 * Applies a live `ai_job` event to the cached job list. Returns null when the job is not in the list yet
 * (for example, someone else just started it), so the caller refetches.
 */
export function mergeAiJobEvent(jobs: readonly AiJob[] | undefined, event: AiJobEvent): AiJob[] | null {
  if (!jobs?.some((job) => job.id === event.jobId)) return null;
  return jobs.map((job) =>
    job.id === event.jobId ? { ...job, status: event.status, progress: event.progress, stage: event.stage } : job,
  );
}
