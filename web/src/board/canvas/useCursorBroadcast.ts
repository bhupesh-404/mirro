import { useEffect, useMemo, type PointerEvent } from 'react';
import type { Awareness } from 'y-protocols/awareness';
import { throttle } from '../../lib/throttle';
import { screenToWorld } from '../model/geometry';
import type { Point } from '../model/types';
import { PRESENCE_INTERVAL_MS } from '../sync/presence';
import type { ViewportStore } from '../viewportStore';

/** Shares this user's cursor (world coordinates) with everyone, at most every 50 ms. */
export function useCursorBroadcast(awareness: Awareness, viewport: ViewportStore) {
  const handlers = useMemo(() => {
    const send = throttle((cursor: Point | null) => awareness.setLocalStateField('cursor', cursor), PRESENCE_INTERVAL_MS);
    return {
      send,
      onPointerMove(event: PointerEvent<HTMLElement>) {
        const bounds = event.currentTarget.getBoundingClientRect();
        send(screenToWorld({ x: event.clientX - bounds.left, y: event.clientY - bounds.top }, viewport.get()));
      },
      onPointerLeave() {
        send(null);
      },
    };
  }, [awareness, viewport]);

  useEffect(() => () => handlers.send.cancel(), [handlers]);
  return handlers;
}

/** Shares which objects this user has selected, so others see them outlined in this user's colour. */
export function useSelectionBroadcast(awareness: Awareness, selection: readonly string[]) {
  useEffect(() => {
    awareness.setLocalStateField('selection', selection);
  }, [awareness, selection]);
}
