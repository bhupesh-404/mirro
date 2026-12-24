/** Short messages shown at the bottom of an open board: errors, and "done" with an optional action. */

export type NoticeTone = 'info' | 'success' | 'error';

export interface NoticeAction {
  label: string;
  run: () => void;
}

export interface Notice {
  id: number;
  tone: NoticeTone;
  message: string;
  action?: NoticeAction;
}

export interface NoticeStore {
  show(notice: Omit<Notice, 'id'>): number;
  dismiss(id: number): void;
  subscribe(listener: () => void): () => void;
  getSnapshot(): readonly Notice[];
}

/** At most this many notices are shown; a new one pushes out the oldest. */
export const MAX_NOTICES = 3;

export function createNoticeStore(max = MAX_NOTICES): NoticeStore {
  let notices: readonly Notice[] = [];
  let nextId = 1;
  const listeners = new Set<() => void>();
  const emit = () => listeners.forEach((listener) => listener());

  return {
    show(notice) {
      const id = nextId++;
      notices = [...notices, { ...notice, id }].slice(-max);
      emit();
      return id;
    },
    dismiss(id) {
      if (!notices.some((notice) => notice.id === id)) return;
      notices = notices.filter((notice) => notice.id !== id);
      emit();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    getSnapshot: () => notices,
  };
}

/** How long a notice stays: longer when it offers an action to take. */
export function noticeDuration(notice: Pick<Notice, 'action' | 'tone'>): number {
  if (notice.action) return 12_000;
  return notice.tone === 'error' ? 8_000 : 5_000;
}
