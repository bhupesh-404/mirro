/** AI jobs. The shapes follow contract sections 5.6 and 5.7. */
import type { Timestamp } from './common';
import { api } from './http';

export type AiJobType = 'cluster' | 'diagram' | 'summary' | 'critique';

export type AiJobStatus = 'queued' | 'running' | 'succeeded' | 'failed' | 'undone';

export type AiJobRequest =
  | { type: 'cluster'; objectIds: string[] }
  | { type: 'diagram'; prompt: string; x?: number; y?: number }
  | { type: 'summary' }
  | { type: 'critique' };

/** Union of the per-type `result` shapes in contract 5.6. */
export interface AiJobResult {
  themes?: Array<{ label: string; noteIds: string[] }>;
  frameIds?: string[];
  title?: string;
  nodeCount?: number;
  edgeCount?: number;
  frameId?: string;
  summary?: string;
  actionItems?: string[];
  commentIds?: string[];
}

export interface AiJob {
  id: string;
  type: AiJobType;
  status: AiJobStatus;
  progress: number;
  stage: string | null;
  result: AiJobResult | null;
  error: string | null;
  userName: string;
  createdAt: Timestamp;
}

/** Board stream events (contract 5.7). */
export interface AiJobEvent {
  jobId: string;
  boardId: string;
  type: AiJobType;
  status: AiJobStatus;
  progress: number;
  stage: string | null;
}

export const aiApi = {
  list: (boardId: string) => api<AiJob[]>(`/boards/${boardId}/ai/jobs`),
  create: (boardId: string, request: AiJobRequest) =>
    api<Pick<AiJob, 'id' | 'type' | 'status'>>(`/boards/${boardId}/ai/jobs`, { method: 'POST', body: request }),
  undo: (boardId: string, jobId: string) => api<{ undone: boolean }>(`/boards/${boardId}/ai/jobs/${jobId}/undo`, { method: 'POST' }),
};
