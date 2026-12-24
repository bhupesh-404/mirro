/** Comments on a board. */
import type { Timestamp } from './common';
import { api } from './http';

export interface Comment {
  id: string;
  objectId: string | null;
  parentId: string | null;
  authorId: string;
  authorName: string;
  body: string;
  mentions: string[];
  resolved: boolean;
  createdAt: Timestamp;
}

export interface NewComment {
  objectId?: string | null;
  parentId?: string | null;
  body: string;
  mentions?: string[];
}

export const commentApi = {
  list: (boardId: string) => api<Comment[]>(`/boards/${boardId}/comments`),
  create: (boardId: string, body: NewComment) => api<Comment>(`/boards/${boardId}/comments`, { method: 'POST', body }),
  setResolved: (boardId: string, commentId: string, resolved: boolean) =>
    api<Comment>(`/boards/${boardId}/comments/${commentId}`, { method: 'PATCH', body: { resolved } }),
  remove: (boardId: string, commentId: string) =>
    api<void>(`/boards/${boardId}/comments/${commentId}`, { method: 'DELETE' }),
};
