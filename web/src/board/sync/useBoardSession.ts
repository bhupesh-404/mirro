import { useEffect, useState, useSyncExternalStore } from 'react';
import { BoardSession, type SessionStatus } from './BoardSession';

/** Opens the board's Yjs session while mounted and closes it on unmount or when the board or user changes. */
export function useBoardSession(boardId: string, token: string, userId: string, userName: string): BoardSession | null {
  const [session, setSession] = useState<BoardSession | null>(null);

  useEffect(() => {
    const opened = new BoardSession(boardId, token, { id: userId, name: userName });
    setSession(opened);
    return () => {
      opened.destroy();
      setSession(null);
    };
  }, [boardId, token, userId, userName]);

  return session;
}

export function useSessionStatus(session: BoardSession): SessionStatus {
  return useSyncExternalStore(session.subscribeStatus, session.getStatus);
}
