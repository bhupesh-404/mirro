import { authApi } from '../api/endpoints';
import type { AppConfig } from '../api/types';
import { backoffDelay } from '../lib/backoff';
import { saveTabToken } from './tokenStore';

const CONFIG_ATTEMPTS = 3;

/**
 * Whether a `?token=` link signs this tab in. Yes when the server has eval hooks on; also when the config could
 * not be read at all, so a network blip never silently drops the link token (the tab would otherwise open as
 * whoever is signed in already). If the server does not accept the token, it answers 401 and the tab goes to login.
 */
export function shouldAdoptLinkToken(config: AppConfig | null): boolean {
  return config === null || config.evalHooks;
}

/** `GET /api/config`, retried a few times (300 ms, 600 ms); null if it still cannot be read. */
async function readConfig(): Promise<AppConfig | null> {
  for (let attempt = 0; attempt < CONFIG_ATTEMPTS; attempt++) {
    try {
      return await authApi.config();
    } catch {
      if (attempt < CONFIG_ATTEMPTS - 1) await new Promise((resolve) => setTimeout(resolve, backoffDelay(attempt, 300, 1_200)));
    }
  }
  return null;
}

/**
 * Board links may carry `?token=<jwt>` (contract section 10). When the server has eval hooks on, that token
 * signs in this tab only. The token is removed from the address bar first, so it is not shared or bookmarked.
 * Runs once before the app renders.
 */
export async function adoptLinkToken(): Promise<void> {
  const url = new URL(window.location.href);
  const token = url.searchParams.get('token');
  if (!token) return;

  url.searchParams.delete('token');
  window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash);

  if (shouldAdoptLinkToken(await readConfig())) saveTabToken(token);
}
