import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Awareness } from 'y-protocols/awareness';
import * as Y from 'yjs';
import { keepPresenceAlive } from '../../../src/board/sync/keepPresenceAlive';

class FakeWorker {
  static last: FakeWorker;
  onmessage: (() => void) | null = null;
  terminate = vi.fn();
  constructor() {
    FakeWorker.last = this;
  }
}

describe('keepPresenceAlive', () => {
  let doc: Y.Doc;
  let awareness: Awareness;
  let renewals: number;

  beforeEach(() => {
    vi.stubGlobal('Worker', FakeWorker);
    doc = new Y.Doc();
    awareness = new Awareness(doc);
    awareness.setLocalState({ user: 'Ada' });
    renewals = 0;
    awareness.on('update', () => (renewals += 1));
  });

  afterEach(() => {
    doc.destroy();
    vi.unstubAllGlobals();
  });

  it('renews the presence on each tick while the tab is in the background', () => {
    vi.stubGlobal('document', { hidden: true });
    keepPresenceAlive(awareness);
    FakeWorker.last.onmessage?.();
    expect(renewals).toBe(1);
    expect(awareness.getLocalState()).toEqual({ user: 'Ada' });
  });

  it('leaves a visible tab, and one that already left the board, alone', () => {
    vi.stubGlobal('document', { hidden: false });
    keepPresenceAlive(awareness);
    FakeWorker.last.onmessage?.();
    expect(renewals).toBe(0);

    vi.stubGlobal('document', { hidden: true });
    awareness.setLocalState(null);
    renewals = 0;
    FakeWorker.last.onmessage?.();
    expect(renewals).toBe(0);
  });

  it('stops with the board', () => {
    keepPresenceAlive(awareness)();
    expect(FakeWorker.last.terminate).toHaveBeenCalled();
  });
});
