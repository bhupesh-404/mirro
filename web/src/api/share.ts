/** Opening and accepting a share link. */
import type { ShareRole } from './common';
import { api } from './http';

export interface ShareInfo {
  boardId: string;
  boardTitle: string;
  role: ShareRole;
}

export const shareApi = {
  info: (token: string) => api<ShareInfo>(`/share/${token}`),
  accept: (token: string) => api<{ boardId: string; role: ShareRole }>(`/share/${token}/accept`, { method: 'POST' }),
};
