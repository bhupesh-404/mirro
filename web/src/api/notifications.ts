/** The user's notifications. */
import type { Timestamp } from './common';
import { api } from './http';

export interface AppNotification {
  id: string;
  type: 'mention' | 'reply';
  boardId: string;
  boardTitle: string;
  commentId: string | null;
  actorName: string;
  preview: string;
  read: boolean;
  createdAt: Timestamp;
}

export const notificationApi = {
  list: () => api<AppNotification[]>('/notifications'),
  markRead: (id: string) => api<void>(`/notifications/${id}/read`, { method: 'POST' }),
  markAllRead: () => api<void>('/notifications/read-all', { method: 'POST' }),
};
