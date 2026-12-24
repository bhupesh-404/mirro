/** Request and response shapes from contract section 5. */

export type Role = 'owner' | 'editor' | 'commenter' | 'viewer';

/** The contract does not fix a time format; both ISO strings and epoch milliseconds parse with `new Date()`. */
export type Timestamp = string | number;

export interface User {
  id: string;
  email: string;
  name: string;
}

export interface AuthResponse {
  token: string;
  user: User;
}

export interface AppConfig {
  evalHooks: boolean;
  /** The AI provider the server is set to use, for example 'claude', 'ollama' or 'stub'. */
  aiProvider: string;
}

export interface Workspace {
  id: string;
  name: string;
  role: Role;
}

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

export type ShareRole = Exclude<Role, 'owner'>;

export interface ShareLink {
  token: string;
  role: ShareRole;
  url: string;
  createdAt?: Timestamp;
}

export interface ShareInfo {
  boardId: string;
  boardTitle: string;
  role: ShareRole;
}

export interface Version {
  id: string;
  label: string | null;
  kind: 'auto' | 'manual' | 'restore';
  objectCount: number;
  createdAt: Timestamp;
  createdByName: string | null;
}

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
