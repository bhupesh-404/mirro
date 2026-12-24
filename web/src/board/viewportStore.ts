import { useSyncExternalStore } from 'react';
import type { Viewport } from './model/geometry';

/**
 * The pan/zoom of this tab. It changes every frame while panning, so it lives in a tiny store: only the canvas
 * and zoom controls subscribe, and actions read it on demand without re-rendering the rest of the board.
 */
export interface ViewportStore {
  get(): Viewport;
  set(update: Viewport | ((current: Viewport) => Viewport)): void;
  subscribe(listener: () => void): () => void;
}

export function createViewportStore(initial: Viewport = { x: 0, y: 0, scale: 1 }): ViewportStore {
  let viewport = initial;
  const listeners = new Set<() => void>();
  return {
    get: () => viewport,
    set(update) {
      viewport = typeof update === 'function' ? update(viewport) : update;
      listeners.forEach((listener) => listener());
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

export function useViewport(store: ViewportStore): Viewport {
  return useSyncExternalStore(store.subscribe, store.get);
}
