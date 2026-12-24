import { useEffect, useEffectEvent } from 'react';
import { backoffDelay } from '../lib/backoff';

type Handlers = Record<string, (data: unknown) => void>;

/** Name of the event the API sends when its own event feed restarted and clients may have missed events. */
export const RESYNC_EVENT = 'resync';

/** First retry after 1 s, then doubling up to 30 s. */
const RETRY_BASE_MS = 1_000;
const RETRY_MAX_MS = 30_000;

/** The JSON payload of an event; undefined for an empty or malformed one (a bare `resync`, for example). */
export function parseEventData(data: unknown): unknown {
  if (typeof data !== 'string' || data === '') return undefined;
  try {
    return JSON.parse(data);
  } catch {
    return undefined;
  }
}

/**
 * Listens to a Server-Sent Events stream while mounted. The token travels as `?access_token=` because
 * EventSource cannot send headers (contract section 2).
 *
 * `EventSource` retries a dropped stream by itself, but gives up for good after any non-200 answer (a proxy's
 * 502 while the API restarts, a 401). Then the stream is reopened here with backoff. `onResync` runs on every
 * (re)open and on a `resync` event, so callers refetch whatever events they may have missed.
 *
 * The stream is closed while the tab is hidden and reopened (with that refetch) when it is shown again. Over
 * HTTP/1.1 a browser allows only 6 connections per site and every open stream holds one, so streams left open in
 * background tabs would leave no connection for anything else (the board's live sync uses a WebSocket and is
 * not affected).
 */
export function useEventStream(url: string | null, handlers: Handlers, onResync?: () => void) {
  const onEvent = useEffectEvent((name: string, data: unknown) => handlers[name]?.(data));
  const resync = useEffectEvent(() => onResync?.());
  const eventNames = Object.keys(handlers).join(',');

  useEffect(() => {
    if (!url) return;
    let source: EventSource | null = null;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    let attempt = 0;
    let stopped = false;
    let paused = false;

    const open = () => {
      retryTimer = null;
      if (stopped || paused) return;
      const current = new EventSource(url);
      source = current;
      current.addEventListener('open', () => {
        attempt = 0;
        resync();
      });
      current.addEventListener(RESYNC_EVENT, () => resync());
      for (const name of eventNames.split(',').filter(Boolean)) {
        current.addEventListener(name, (event) => onEvent(name, parseEventData((event as MessageEvent<unknown>).data)));
      }
      current.addEventListener('error', () => {
        // While CONNECTING the browser is already retrying; only a CLOSED stream needs a new EventSource.
        if (stopped || paused || current.readyState !== EventSource.CLOSED) return;
        current.close();
        retryTimer = setTimeout(open, backoffDelay(attempt++, RETRY_BASE_MS, RETRY_MAX_MS));
      });
    };

    const close = () => {
      if (retryTimer !== null) clearTimeout(retryTimer);
      retryTimer = null;
      source?.close();
      source = null;
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        paused = true;
        close();
      } else if (paused) {
        paused = false;
        attempt = 0;
        open();
      }
    };

    document.addEventListener('visibilitychange', onVisibilityChange);
    if (document.visibilityState === 'hidden') paused = true;
    else open();
    return () => {
      stopped = true;
      document.removeEventListener('visibilitychange', onVisibilityChange);
      close();
    };
  }, [url, eventNames]);
}

export function streamUrl(path: string, token: string | null): string | null {
  return token ? `/api${path}?access_token=${encodeURIComponent(token)}` : null;
}
