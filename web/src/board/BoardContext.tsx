import { createContext, use } from 'react';
import type { User } from '../api/auth';
import type { Board } from '../api/boards';
import type { Role } from '../api/common';
import type { NoticeStore } from './notices';
import type { BoardSession } from './sync/BoardSession';
import type { ViewportStore } from './viewportStore';

export interface Capabilities {
  edit: boolean;
  comment: boolean;
  share: boolean;
}

/** What each role may do (contract section 3). The server enforces the same rules. */
export function capabilitiesFor(role: Role): Capabilities {
  return {
    edit: role === 'owner' || role === 'editor',
    comment: role !== 'viewer',
    share: role === 'owner',
  };
}

/** Things every part of an open board needs and that rarely change. */
export interface BoardContextValue {
  board: Board;
  user: User;
  token: string;
  can: Capabilities;
  session: BoardSession;
  viewport: ViewportStore;
  /** Toast-style messages at the bottom of the board (errors, "done" with an undo action). */
  notices: NoticeStore;
}

export const BoardContext = createContext<BoardContextValue | null>(null);

export function useBoard(): BoardContextValue {
  const value = use(BoardContext);
  if (!value) throw new Error('useBoard must be used inside an open board');
  return value;
}
