import { describe, expect, it } from 'vitest';
import type { AiJob, AiJobEvent } from '../../../../src/api/types';
import { AI_JOB_POLL_MS, aiJobsPollInterval, finishedJobsAmong, hasActiveJob, isFinished, mergeAiJobEvent } from '../../../../src/board/panels/ai/aiJobs';

const job: AiJob = { id: 'j1', type: 'summary', status: 'queued', progress: 0, stage: null, result: null, error: null, userName: 'Ada', createdAt: 0 };
const event: AiJobEvent = { jobId: 'j1', boardId: 'b', type: 'summary', status: 'running', progress: 40, stage: 'Asking the AI' };

describe('mergeAiJobEvent', () => {
  it('updates progress and stage of a known job', () => {
    expect(mergeAiJobEvent([job], event)).toEqual([{ ...job, status: 'running', progress: 40, stage: 'Asking the AI' }]);
  });

  it('asks for a refetch when the job is unknown', () => {
    expect(mergeAiJobEvent([job], { ...event, jobId: 'other' })).toBeNull();
    expect(mergeAiJobEvent(undefined, event)).toBeNull();
  });
});

describe('isFinished', () => {
  it('is true only for end states', () => {
    expect(isFinished('running')).toBe(false);
    expect(isFinished('succeeded')).toBe(true);
    expect(isFinished('undone')).toBe(true);
  });
});

describe('polling fallback', () => {
  it('polls while a job is queued or running', () => {
    expect(hasActiveJob([job])).toBe(true);
    expect(aiJobsPollInterval([{ ...job, status: 'succeeded' }, { ...job, id: 'j2', status: 'running' }])).toBe(AI_JOB_POLL_MS);
  });

  it('stops once every job has finished, or before the list has loaded', () => {
    expect(aiJobsPollInterval([{ ...job, status: 'failed' }, { ...job, id: 'j2', status: 'undone' }])).toBe(false);
    expect(aiJobsPollInterval(undefined)).toBe(false);
    expect(hasActiveJob([])).toBe(false);
  });
});

describe('finishedJobsAmong', () => {
  const jobs: AiJob[] = [
    { ...job, id: 'mine-done', status: 'succeeded' },
    { ...job, id: 'mine-running', status: 'running' },
    { ...job, id: 'theirs-done', status: 'succeeded' },
    { ...job, id: 'mine-failed', status: 'failed' },
  ];

  it('returns only finished jobs this tab started', () => {
    expect(finishedJobsAmong(jobs, ['mine-done', 'mine-running', 'mine-failed']).map((j) => j.id)).toEqual(['mine-done', 'mine-failed']);
  });

  it('returns nothing without a list or without started jobs', () => {
    expect(finishedJobsAmong(undefined, ['mine-done'])).toEqual([]);
    expect(finishedJobsAmong(jobs, [])).toEqual([]);
  });
});
