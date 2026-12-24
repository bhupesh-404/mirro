/** Workspaces and the boards in them. */
import type { Board, BoardSummary } from './boards';
import type { Role } from './common';
import { api } from './http';

export interface Workspace {
  id: string;
  name: string;
  role: Role;
}

export const workspaceApi = {
  list: () => api<Workspace[]>('/workspaces'),
  create: (name: string) => api<Workspace>('/workspaces', { method: 'POST', body: { name } }),
  boards: (workspaceId: string) => api<BoardSummary[]>(`/workspaces/${workspaceId}/boards`),
  createBoard: (workspaceId: string, title: string) =>
    api<Board>(`/workspaces/${workspaceId}/boards`, { method: 'POST', body: { title } }),
};
