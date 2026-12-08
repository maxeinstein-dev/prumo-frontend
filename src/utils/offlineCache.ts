import { MutationCache, dehydrate, hydrate, type DehydratedState, type QueryClient, type QueryKey } from '@tanstack/react-query';

/**
 * Last known data while the API wakes up (cold start of the free Render plan).
 *
 * The react-query cache of the current user and household is saved to the storage (localStorage). On the next opening it
 * is put back before the screens render, marked stale, so the screens show it and ask the API again at once. Until the
 * API answers, the data is "possibly out of date" (`createStaleTracker`) and every write is refused
 * (`createGuardedMutationCache`): nothing is queued and no success is faked.
 *
 * Rules: one user and one household per snapshot (another scope is dropped, never shown); only keys of the current
 * household and a few user-level reads are saved; no device, Open Finance or anything carrying a token-like field; the
 * snapshot expires after OFFLINE_CACHE_MAX_AGE_MS and with every app version (buster). Logout removes it.
 * Covered by tests/t87_offline_cache.mts.
 */

export const OFFLINE_CACHE_KEY = 'prumo_offline_cache';
export const OFFLINE_CACHE_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
/**
 * How long the queries keep trying a waking-up API before failing as usual. A cold start of the free Render plan takes
 * about a minute; past this a screen with no saved copy shows its error ("Tentar de novo") instead of loading forever.
 */
export const OFFLINE_RETRY_LIMIT_MS = 90_000;
export const OFFLINE_NOTICE_TEXT =
  'Sem resposta do servidor: estes são os últimos dados salvos e podem estar desatualizados. Nada é salvo até ele responder.';
export const OFFLINE_WRITE_BLOCKED_MESSAGE =
  'O servidor ainda não respondeu. Nada foi salvo; tente de novo quando os dados atualizarem.';

export interface CacheScope {
  userId: string;
  householdId: string;
}

export interface CacheStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface SnapshotOptions {
  now: number;
  /** App version: a snapshot of another version is not restored. */
  buster: string;
}

interface Snapshot {
  v: 1;
  buster: string;
  scope: string;
  savedAt: number;
  state: DehydratedState;
}

/** Roots never saved, whatever the key: device secrets and the Open Finance connection. */
const NEVER_ROOTS = new Set(['devices', 'open-finance', 'notifications']);

/** Reads that belong to the user, not to a household, and are needed to open the screens. Exact keys. */
const USER_LEVEL_KEYS = [['auth', 'me'], ['households'], ['users', 'me']];

const SECRET_FIELD = /token|secret|password/i;

function validScope(scope: CacheScope | null | undefined): scope is CacheScope {
  return !!scope && typeof scope.userId === 'string' && scope.userId.length > 0
    && typeof scope.householdId === 'string' && scope.householdId.length > 0;
}

const scopeId = (scope: CacheScope): string => `${scope.userId}|${scope.householdId}`;

function keyMentions(value: unknown, householdId: string): boolean {
  if (value === householdId) return true;
  if (Array.isArray(value)) return value.some((v) => keyMentions(v, householdId));
  if (value && typeof value === 'object') return Object.values(value).some((v) => keyMentions(v, householdId));
  return false;
}

/** Whether a query of this key may be saved while `householdId` is the current household. */
export function shouldPersistQuery(queryKey: QueryKey, householdId: string): boolean {
  if (!Array.isArray(queryKey) || queryKey.length === 0) return false;
  if (NEVER_ROOTS.has(String(queryKey[0]))) return false;
  if (USER_LEVEL_KEYS.some((k) => k.length === queryKey.length && k.every((part, i) => part === queryKey[i]))) return true;
  return keyMentions(queryKey, householdId);
}

/** True when some property name, at any depth, looks like a token, a secret or a password. */
export function hasSecretField(data: unknown): boolean {
  if (Array.isArray(data)) return data.some(hasSecretField);
  if (data && typeof data === 'object') {
    return Object.entries(data).some(([k, v]) => SECRET_FIELD.test(k) || hasSecretField(v));
  }
  return false;
}

/** Saves the cache of this scope. False when there is no scope or the storage refused it (full, private mode). */
export function saveSnapshot(client: QueryClient, storage: CacheStorage, scope: CacheScope | null, opts: SnapshotOptions): boolean {
  if (!validScope(scope)) return false;
  try {
    // Data whose last refetch failed is still the last known data: saved as data, without the failure.
    const dehydrated = dehydrate(client, {
      shouldDehydrateQuery: (query) =>
        query.state.data !== undefined
        && query.state.dataUpdatedAt > 0
        && shouldPersistQuery(query.queryKey, scope.householdId)
        && !hasSecretField(query.state.data),
      shouldDehydrateMutation: () => false,
    });
    const state: DehydratedState = {
      mutations: [],
      queries: dehydrated.queries.map((q) => ({
        ...q,
        state: { ...q.state, status: 'success', error: null, fetchFailureCount: 0, fetchFailureReason: null },
      })),
    };
    const snapshot: Snapshot = { v: 1, buster: opts.buster, scope: scopeId(scope), savedAt: opts.now, state };
    storage.setItem(OFFLINE_CACHE_KEY, JSON.stringify(snapshot));
    return true;
  } catch {
    return false;
  }
}

export function clearSnapshot(storage: CacheStorage): void {
  try {
    storage.removeItem(OFFLINE_CACHE_KEY);
  } catch {
    // storage unavailable: nothing to clear
  }
}

/**
 * Puts the saved cache back when it is of this same user and household, recent and of this app version. The restored
 * queries are marked invalid (without fetching here), so the screens that read them ask the API again when they mount.
 * A snapshot that does not fit is removed. Returns whether something was restored.
 */
export function restoreSnapshot(client: QueryClient, storage: CacheStorage, scope: CacheScope | null, opts: SnapshotOptions): boolean {
  if (!validScope(scope)) return false;
  let snapshot: Snapshot | null = null;
  try {
    const raw = storage.getItem(OFFLINE_CACHE_KEY);
    if (!raw) return false;
    snapshot = JSON.parse(raw) as Snapshot;
  } catch {
    clearSnapshot(storage);
    return false;
  }
  const fits = !!snapshot && snapshot.v === 1
    && snapshot.buster === opts.buster
    && snapshot.scope === scopeId(scope)
    && typeof snapshot.savedAt === 'number'
    && opts.now - snapshot.savedAt <= OFFLINE_CACHE_MAX_AGE_MS
    && Array.isArray(snapshot.state?.queries);
  if (!fits) {
    clearSnapshot(storage);
    return false;
  }
  const queries = snapshot!.state.queries.filter((q) => shouldPersistQuery(q.queryKey, scope.householdId));
  if (queries.length === 0) return false;
  hydrate(client, { mutations: [], queries });
  const hashes = new Set(queries.map((q) => q.queryHash));
  void client.invalidateQueries({ predicate: (q) => hashes.has(q.queryHash), refetchType: 'none' });
  return true;
}

/**
 * react-query assumes the phone is online until a browser "online"/"offline" event, and a page opened in airplane mode
 * gets none: its reads would fire, fail and retry instead of waiting (paused). Call once at start with the phone's report.
 */
export function syncOnlineManager(manager: { setOnline(online: boolean): void }, nav?: { onLine?: boolean }): void {
  manager.setOnline(nav?.onLine !== false);
}

export interface StaleTracker {
  /** Call after restoreSnapshot returned true. */
  markRestored(): void;
  /** The backend answered (utils/apiAnswer.ts): the screens are no longer the saved copy. */
  apiAnswered(): void;
  /** Logout: the next session starts without the stale state. */
  reset(): void;
  /** True while the screens show restored data and the API has not answered yet. */
  isStale(): boolean;
  /** How long it has been stale (0 when not stale). */
  staleForMs(): number;
  subscribe(listener: () => void): () => void;
}

/**
 * Stale from a restore until the backend itself answers. A query success is not the signal: some query functions
 * swallow the network error and return a default.
 */
export function createStaleTracker(now: () => number = Date.now): StaleTracker {
  let stale = false;
  let since = 0;
  const listeners = new Set<() => void>();
  const set = (value: boolean) => {
    if (stale === value) return;
    stale = value;
    since = value ? now() : 0;
    listeners.forEach((l) => l());
  };
  return {
    markRestored: () => set(true),
    apiAnswered: () => set(false),
    reset: () => set(false),
    isStale: () => stale,
    staleForMs: () => (stale ? now() - since : 0),
    subscribe: (listener) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}

const WAKING_UP_STATUS = new Set([502, 503, 504]);

/** No answer (utils/api.ts NetworkError, a timeout) or a gateway answer of a host still waking up. */
function isWakeUpFailure(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const e = error as { name?: unknown; status?: unknown };
  return e.name === 'NetworkError' || (typeof e.status === 'number' && WAKING_UP_STATUS.has(e.status));
}

/**
 * Default `retry` of the queries: while the screens show the saved copy, a query that failed because the API is still
 * waking up tries again, for up to OFFLINE_RETRY_LIMIT_MS; otherwise the usual single retry. The screens keep showing
 * the saved data over a failed refetch (utils/loadFailure.ts), so only a screen with no saved copy shows an error.
 */
export function staleAwareRetry(tracker: Pick<StaleTracker, 'isStale' | 'staleForMs'>): (failureCount: number, error: unknown) => boolean {
  return (failureCount, error) =>
    (tracker.isStale() && tracker.staleForMs() < OFFLINE_RETRY_LIMIT_MS && isWakeUpFailure(error)) || failureCount < 1;
}

/** A mutation cache that refuses every write while the data is stale; `meta.allowWhileStale` lets one through. */
export function createGuardedMutationCache(tracker: Pick<StaleTracker, 'isStale'>): MutationCache {
  return new MutationCache({
    onMutate: (_variables, mutation) => {
      if (tracker.isStale() && !mutation.options.meta?.allowWhileStale) {
        throw new Error(OFFLINE_WRITE_BLOCKED_MESSAGE);
      }
    },
  });
}

/**
 * Saves the cache a moment after it changes, with the scope of that moment. The returned stop() drops a pending save
 * (on logout nothing is written after the cache is cleared).
 */
export function startPersisting(
  client: QueryClient,
  storage: CacheStorage,
  getScope: () => CacheScope | null,
  opts: { buster: string; delayMs?: number },
): () => void {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let stopped = false;
  const flush = () => {
    timer = null;
    if (!stopped) saveSnapshot(client, storage, getScope(), { now: Date.now(), buster: opts.buster });
  };
  const unsubscribe = client.getQueryCache().subscribe((event) => {
    if (stopped || timer) return;
    if (event.type !== 'updated' && event.type !== 'removed') return;
    timer = setTimeout(flush, opts.delayMs ?? 1000);
  });
  return () => {
    stopped = true;
    if (timer) clearTimeout(timer);
    timer = null;
    unsubscribe();
  };
}
