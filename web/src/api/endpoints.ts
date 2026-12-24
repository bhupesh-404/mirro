import { api } from './http';
import type {
  AiJob,
  AiJobRequest,
  AppConfig,
  AppNotification,
  AuthResponse,
  Board,
  BoardSummary,
  Comment,
  Member,
  NewComment,
  Role,
  ShareInfo,
  ShareLink,
  ShareRole,
  User,
  Version,
  Workspace,
} from './types';

const post = 'POST';

export const authApi = {
  signup: (body: { email: string; name: string; password: string }) =>
    api<AuthResponse>('/auth/signup', { method: post, body }),
  login: (body: { email: string; password: string }) => api<AuthResponse>('/auth/login', { method: post, body }),
  me: () => api<User>('/auth/me'),
  config: () => api<AppConfig>('/config'),
};

export const workspaceApi = {
  list: () => api<Workspace[]>('/workspaces'),
  create: (name: string) => api<Workspace>('/workspaces', { method: post, body: { name } }),
  boards: (workspaceId: string) => api<BoardSummary[]>(`/workspaces/${workspaceId}/boards`),
  createBoard: (workspaceId: string, title: string) =>
    api<Board>(`/workspaces/${workspaceId}/boards`, { method: post, body: { title } }),
};

export const boardApi = {
  get: (boardId: string) => api<Board>(`/boards/${boardId}`),
  shared: () => api<BoardSummary[]>('/boards/shared'),
  members: (boardId: string) => api<Member[]>(`/boards/${boardId}/members`),
  setMemberRole: (boardId: string, userId: string, role: Role) =>
    api<Member>(`/boards/${boardId}/members/${userId}`, { method: 'PUT', body: { role } }),
  shareLinks: (boardId: string) => api<ShareLink[]>(`/boards/${boardId}/share-links`),
  createShareLink: (boardId: string, role: ShareRole) =>
    api<ShareLink>(`/boards/${boardId}/share-links`, { method: post, body: { role } }),
  revokeShareLink: (boardId: string, token: string) =>
    api<void>(`/boards/${boardId}/share-links/${token}`, { method: 'DELETE' }),
};

export const shareApi = {
  info: (token: string) => api<ShareInfo>(`/share/${token}`),
  accept: (token: string) => api<{ boardId: string; role: ShareRole }>(`/share/${token}/accept`, { method: post }),
};

export const versionApi = {
  list: (boardId: string) => api<Version[]>(`/boards/${boardId}/versions`),
  save: (boardId: string, label: string) => api<{ id: string }>(`/boards/${boardId}/versions`, { method: post, body: { label } }),
  restore: (boardId: string, versionId: string) =>
    api<{ restored: boolean }>(`/boards/${boardId}/versions/${versionId}/restore`, { method: post }),
};

export const commentApi = {
  list: (boardId: string) => api<Comment[]>(`/boards/${boardId}/comments`),
  create: (boardId: string, body: NewComment) => api<Comment>(`/boards/${boardId}/comments`, { method: post, body }),
  setResolved: (boardId: string, commentId: string, resolved: boolean) =>
    api<Comment>(`/boards/${boardId}/comments/${commentId}`, { method: 'PATCH', body: { resolved } }),
  remove: (boardId: string, commentId: string) =>
    api<void>(`/boards/${boardId}/comments/${commentId}`, { method: 'DELETE' }),
};

export const notificationApi = {
  list: () => api<AppNotification[]>('/notifications'),
  markRead: (id: string) => api<void>(`/notifications/${id}/read`, { method: post }),
  markAllRead: () => api<void>('/notifications/read-all', { method: post }),
};

export const aiApi = {
  list: (boardId: string) => api<AiJob[]>(`/boards/${boardId}/ai/jobs`),
  create: (boardId: string, request: AiJobRequest) =>
    api<Pick<AiJob, 'id' | 'type' | 'status'>>(`/boards/${boardId}/ai/jobs`, { method: post, body: request }),
  undo: (boardId: string, jobId: string) => api<{ undone: boolean }>(`/boards/${boardId}/ai/jobs/${jobId}/undo`, { method: post }),
};
