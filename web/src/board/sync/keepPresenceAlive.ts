import type { Awareness } from 'y-protocols/awareness';

/**
 * Keeps this person visible to the others while the tab is in the background. Everyone drops a person after 30 s
 * without news, and a background tab's own timers may run only once a minute, so without this their avatar and
 * cursor would blink off and on. While the tab is visible, the awareness renews itself. Returns a stop function.
 */
export function keepPresenceAlive(awareness: Awareness): () => void {
  const heartbeat = new Worker(new URL('./heartbeat.worker.ts', import.meta.url), { type: 'module' });
  heartbeat.onmessage = () => {
    const state = awareness.getLocalState();
    if (document.hidden && state) awareness.setLocalState(state);
  };
  return () => heartbeat.terminate();
}
