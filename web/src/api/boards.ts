/** Boards, their members and their share links. */
import type { Role, ShareRole, Timestamp } from './common';
import { api } from './http';

export interface BoardSummary {
  id: string;
  title: string;
  role: Role;
  updatedAt: Timestamp;
}

export interface Board {
  id: string;
  title: string;
  workspaceId: string;
  role: Role;
}

export interface Member {
  userId: string;
  name: string;
  email: string;
  role: Role;
}

export interface ShareLink {
  token: string;
  role: ShareRole;
  url: string;
  createdAt?: Timestamp;
}

export const boardApi = {
  get: (boardId: string) => api<Board>(`/boards/${boardId}`),
  shared: () => api<BoardSummary[]>('/boards/shared'),
  members: (boardId: string) => api<Member[]>(`/boards/${boardId}/members`),
  setMemberRole: (boardId: string, userId: string, role: Role) =>
    api<Member>(`/boards/${boardId}/members/${userId}`, { method: 'PUT', body: { role } }),
  shareLinks: (boardId: string) => api<ShareLink[]>(`/boards/${boardId}/share-links`),
  createShareLink: (boardId: string, role: ShareRole) =>
    api<ShareLink>(`/boards/${boardId}/share-links`, { method: 'POST', body: { role } }),
  revokeShareLink: (boardId: string, token: string) =>
    api<void>(`/boards/${boardId}/share-links/${token}`, { method: 'DELETE' }),
};
