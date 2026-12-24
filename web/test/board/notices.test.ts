import { describe, expect, it, vi } from 'vitest';
import { createNoticeStore, noticeDuration } from '../../src/board/notices';

describe('createNoticeStore', () => {
  it('shows notices in order and dismisses them by id', () => {
    const store = createNoticeStore();
    const first = store.show({ tone: 'info', message: 'one' });
    store.show({ tone: 'error', message: 'two' });
    expect(store.getSnapshot().map((n) => n.message)).toEqual(['one', 'two']);
    store.dismiss(first);
    expect(store.getSnapshot().map((n) => n.message)).toEqual(['two']);
  });

  it('keeps only the newest notices', () => {
    const store = createNoticeStore(2);
    ['a', 'b', 'c'].forEach((message) => store.show({ tone: 'info', message }));
    expect(store.getSnapshot().map((n) => n.message)).toEqual(['b', 'c']);
  });

  it('notifies subscribers on change only, and keeps the snapshot stable otherwise', () => {
    const store = createNoticeStore();
    const listener = vi.fn();
    const unsubscribe = store.subscribe(listener);
    const id = store.show({ tone: 'info', message: 'x' });
    const snapshot = store.getSnapshot();
    expect(store.getSnapshot()).toBe(snapshot);
    store.dismiss(999);
    expect(listener).toHaveBeenCalledTimes(1);
    store.dismiss(id);
    expect(listener).toHaveBeenCalledTimes(2);
    unsubscribe();
    store.show({ tone: 'info', message: 'y' });
    expect(listener).toHaveBeenCalledTimes(2);
  });
});

describe('noticeDuration', () => {
  it('gives actions and errors more time', () => {
    expect(noticeDuration({ tone: 'success', action: { label: 'Undo', run: () => undefined } })).toBeGreaterThan(noticeDuration({ tone: 'error' }));
    expect(noticeDuration({ tone: 'error' })).toBeGreaterThan(noticeDuration({ tone: 'info' }));
  });
});
