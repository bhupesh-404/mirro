/** One place for TanStack Query cache keys, so invalidation from SSE events hits the right entries. */
export const queryKeys = {
  me: (token: string | null) => ['me', token] as const,
  config: ['config'] as const,
  workspaces: ['workspaces'] as const,
  workspaceBoards: (workspaceId: string) => ['workspaces', workspaceId, 'boards'] as const,
  sharedBoards: ['shared-boards'] as const,
  board: (boardId: string) => ['board', boardId] as const,
  members: (boardId: string) => ['board', boardId, 'members'] as const,
  shareLinks: (boardId: string) => ['board', boardId, 'share-links'] as const,
  versions: (boardId: string) => ['board', boardId, 'versions'] as const,
  comments: (boardId: string) => ['board', boardId, 'comments'] as const,
  aiJobs: (boardId: string) => ['board', boardId, 'ai-jobs'] as const,
  shareInfo: (token: string) => ['share', token] as const,
  notifications: ['notifications'] as const,
};
