/**
 * "The API answered": any HTTP answer of the backend, error or not, except the gateway answers of a host still
 * waking up (502, 503, 504 on the free Render plan). No answer at all (network error, timeout) does not count.
 * utils/api.ts calls notifyApiAnswer on every answer; lib/queryClient.ts ends the stale state on the first one
 * (utils/offlineCache.ts). No imports, so tests/t87_offline_cache.mts runs it under tsx.
 */

const WAKING_UP = new Set([502, 503, 504]);

export function isServerAnswer(status: number): boolean {
  return Number.isInteger(status) && status >= 100 && !WAKING_UP.has(status);
}

const listeners = new Set<() => void>();

export function onApiAnswer(listener: () => void): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

export function notifyApiAnswer(status: number): void {
  if (!isServerAnswer(status)) return;
  listeners.forEach((l) => l());
}
