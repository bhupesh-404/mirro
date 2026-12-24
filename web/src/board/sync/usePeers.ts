import { useMemo, useSyncExternalStore } from 'react';
import type { Awareness } from 'y-protocols/awareness';
import { peersFrom, type Peer } from './presence';

interface AwarenessChange {
  added: number[];
  updated: number[];
  removed: number[];
}

/**
 * The other people on the board, re-read only when someone else's presence changes; our own cursor moves do
 * not re-render the presence layer.
 */
export function usePeers(awareness: Awareness): Peer[] {
  const source = useMemo(() => {
    let peers = peersFrom(awareness.getStates(), awareness.clientID);
    return {
      subscribe(listener: () => void) {
        const onChange = ({ added, updated, removed }: AwarenessChange) => {
          const ids = [...added, ...updated, ...removed];
          if (ids.every((id) => id === awareness.clientID)) return;
          peers = peersFrom(awareness.getStates(), awareness.clientID);
          listener();
        };
        awareness.on('change', onChange);
        return () => awareness.off('change', onChange);
      },
      getSnapshot: () => peers,
    };
  }, [awareness]);

  return useSyncExternalStore(source.subscribe, source.getSnapshot);
}
