import { describe, expect, it } from 'vitest';
import { connectionState, isAccessChange, isFinalDenial } from '../../../src/board/sync/connectionState';

const base = { socket: 'connected', online: true, denied: false, everConnected: true } as const;

describe('connectionState', () => {
  it('is connected while the socket is open', () => {
    expect(connectionState(base)).toBe('connected');
  });

  it('is offline when the browser has no network', () => {
    expect(connectionState({ ...base, socket: 'disconnected', online: false })).toBe('offline');
  });

  it('is offline as soon as the network drops, even if the socket still looks open', () => {
    expect(connectionState({ ...base, online: false })).toBe('offline');
  });

  it('distinguishes the first connection from a reconnect', () => {
    expect(connectionState({ ...base, socket: 'connecting', everConnected: false })).toBe('connecting');
    expect(connectionState({ ...base, socket: 'disconnected' })).toBe('reconnecting');
  });

  it('reports a rejected token above everything else', () => {
    expect(connectionState({ ...base, denied: true })).toBe('denied');
  });

  it('shows a reconnect, not a denial, while a temporary auth failure is retried', () => {
    expect(connectionState({ ...base, authRetrying: true })).toBe('reconnecting');
    expect(connectionState({ ...base, authRetrying: true, everConnected: false })).toBe('connecting');
  });
});

describe('isFinalDenial', () => {
  it('is final only for a bad token or no access', () => {
    expect(isFinalDenial('no-access')).toBe(true);
    expect(isFinalDenial('invalid-token')).toBe(true);
  });

  it('treats every other reason as temporary', () => {
    expect(isFinalDenial('unavailable')).toBe(false);
    expect(isFinalDenial('permission-denied')).toBe(false);
    expect(isFinalDenial(undefined)).toBe(false);
  });
});

describe('isAccessChange', () => {
  it('recognises the engine’s "access changed, connect again" close code only', () => {
    expect(isAccessChange(4205)).toBe(true);
    expect(isAccessChange(1006)).toBe(false);
    expect(isAccessChange(undefined)).toBe(false);
  });
});
