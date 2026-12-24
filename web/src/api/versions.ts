/** Version history of a board. */
import type { Timestamp } from './common';
import { api } from './http';

export interface Version {
  id: string;
  label: string | null;
  kind: 'auto' | 'manual' | 'restore';
  objectCount: number;
  createdAt: Timestamp;
  createdByName: string | null;
}

export const versionApi = {
  list: (boardId: string) => api<Version[]>(`/boards/${boardId}/versions`),
  save: (boardId: string, label: string) => api<{ id: string }>(`/boards/${boardId}/versions`, { method: 'POST', body: { label } }),
  restore: (boardId: string, versionId: string) =>
    api<{ restored: boolean }>(`/boards/${boardId}/versions/${versionId}/restore`, { method: 'POST' }),
};
