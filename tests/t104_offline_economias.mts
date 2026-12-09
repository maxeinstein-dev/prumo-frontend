import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { QueryClient } from '@tanstack/react-query';
import { check, checkAsync, frontSrc } from './harness.mts';

// A aba Economias (e as folhas que abrem dela) offline: chaves guardadas, estado "sem conexão" e o puxar-para-atualizar
// que nunca gira para sempre. Lógica de utils/economiasKeys.ts, utils/screenLoadState.ts, utils/pullToRefresh.ts e
// utils/offlineCache.ts. Dados inventados.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const O: any = await import(pathToFileURL(process.env.OFFLINE_CACHE_MODULE || frontSrc('utils/offlineCache.ts')).href);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const K: any = await import(pathToFileURL(process.env.ECONOMIAS_KEYS_MODULE || frontSrc('utils/economiasKeys.ts')).href);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const S: any = await import(pathToFileURL(process.env.SCREEN_LOAD_STATE_MODULE || frontSrc('utils/screenLoadState.ts')).href);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const P: any = await import(pathToFileURL(process.env.PULL_TO_REFRESH_MODULE || frontSrc('utils/pullToRefresh.ts')).href);

console.log('\n[economias offline] utils/economiasKeys.ts, screenLoadState.ts, pullToRefresh.ts');

const HOUSE_A = 'house-a';
const HOUSE_B = 'house-b';
const USER_1 = 'user-1';
const NOW = Date.UTC(2026, 11, 8, 12, 0, 0);
const OPTS = { now: NOW, buster: '1.0.0' };
const memoryStorage = () => {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => (map.has(k) ? map.get(k)! : null),
    setItem: (k: string, v: string) => void map.set(k, v),
    removeItem: (k: string) => void map.delete(k),
  };
};
const client = () => new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 5 * 60 * 1000 } } });

/** Every read the Economias tab and the sheets that open from it (Investimentos, Patrimônio, Metas) make, for one house. */
function economiasKeys(house: string, ids: { account: string; position: string }) {
  return [
    K.savingsScreenKey(house, '2026-12'),
    ['investments', 'portfolio', house, null, null],
    ['savings-goals', { householdId: house }],
    ['savings-goals', 'summary', house],
    ['dashboard', 'net-worth', house, 12],
    K.accountPositionsKey(ids.account, house),
    K.positionDetailKey(ids.position, house),
    K.accountValuationsKey(ids.account, house),
    K.positionRatingKey(ids.position, undefined, house),
  ];
}

check('every key the Economias tab and its sheets read is saved for the current household', () => {
  for (const key of economiasKeys(HOUSE_A, { account: 'acc-1', position: 'pos-1' })) {
    assert.equal(O.shouldPersistQuery(key, HOUSE_A), true, `not saved: ${JSON.stringify(key)}`);
  }
});

check('those keys of another household are never saved', () => {
  for (const key of economiasKeys(HOUSE_B, { account: 'acc-1', position: 'pos-1' })) {
    assert.equal(O.shouldPersistQuery(key, HOUSE_A), false, `leaks: ${JSON.stringify(key)}`);
  }
});

check('the keys keep the prefixes the mutations invalidate', () => {
  const starts = (key: readonly unknown[], prefix: readonly unknown[]) => prefix.every((p, i) => key[i] === p);
  assert.ok(starts(K.accountPositionsKey('acc-1', HOUSE_A), ['investments', 'positions', 'acc-1']));
  assert.ok(starts(K.positionDetailKey('pos-1', HOUSE_A), ['investments', 'position', 'pos-1']));
  assert.ok(starts(K.accountValuationsKey('acc-1', HOUSE_A), ['valuations', 'acc-1']));
  assert.ok(starts(K.positionRatingKey('pos-1', 'me', HOUSE_A), ['investments', 'position-rating', 'pos-1', 'me']));
  assert.ok(starts(K.savingsScreenKey(HOUSE_A, '2026-12'), ['dashboard', 'savings']));
});

await checkAsync('save and restore bring the Economias reads back; the other household stays out of the snapshot', async () => {
  const storage = memoryStorage();
  const a = client();
  for (const key of economiasKeys(HOUSE_A, { account: 'acc-1', position: 'pos-1' })) {
    await a.fetchQuery({ queryKey: key, queryFn: async () => ({ marker: JSON.stringify(key) }) });
  }
  for (const key of economiasKeys(HOUSE_B, { account: 'acc-9', position: 'pos-9' })) {
    await a.fetchQuery({ queryKey: key, queryFn: async () => ({ marker: 'other-house' }) });
  }
  const scope = { userId: USER_1, householdId: HOUSE_A };
  assert.equal(O.saveSnapshot(a, storage, scope, OPTS), true);
  assert.ok(!storage.getItem(O.OFFLINE_CACHE_KEY)!.includes('other-house'), 'the other household leaked');
  const b = client();
  assert.equal(O.restoreSnapshot(b, storage, scope, { ...OPTS, now: NOW + 1000 }), true);
  for (const key of economiasKeys(HOUSE_A, { account: 'acc-1', position: 'pos-1' })) {
    assert.deepEqual(b.getQueryData(key), { marker: JSON.stringify(key) }, `not restored: ${JSON.stringify(key)}`);
  }
});

check('screenLoadState: data wins; no data offline is "offline", never "loading"; no data and a failure is "error"', () => {
  const base = { hasData: false, isError: false, fetchStatus: 'idle', online: true };
  assert.equal(S.screenLoadState({ ...base, hasData: true, isError: true, fetchStatus: 'paused', online: false }), 'data');
  assert.equal(S.screenLoadState({ ...base, fetchStatus: 'fetching' }), 'loading');
  assert.equal(S.screenLoadState({ ...base, fetchStatus: 'paused', online: false }), 'offline');
  assert.equal(S.screenLoadState({ ...base, fetchStatus: 'paused' }), 'offline');
  assert.equal(S.screenLoadState({ ...base, isError: true, online: false }), 'offline');
  assert.equal(S.screenLoadState({ ...base, isError: true }), 'error');
});

check('the offline text is short, in Portuguese, and says nothing was saved', () => {
  assert.match(S.offlineEmptyTitle(), /Sem conexão/);
  assert.match(S.offlineEmptyText(), /nada guardado|não há dados guardados|sem dados guardados/i);
});

await checkAsync('boundedRefresh ends by itself when the refresh never answers (paused queries offline)', async () => {
  const never = new Promise<void>(() => {});
  const started = Date.now();
  await P.boundedRefresh(never, 40);
  assert.ok(Date.now() - started < 1000);
  assert.ok(P.PULL_REFRESH_MAX_MS <= 15_000, 'the indicator may not spin longer than 15 s');
});

await checkAsync('boundedRefresh passes a fast refresh through, and swallows its failure', async () => {
  assert.equal(await P.boundedRefresh(Promise.resolve('ok'), 1000), 'ok');
  assert.equal(await P.boundedRefresh(Promise.reject(new Error('down')), 1000), undefined);
});

check('screenLoadState: a read that cannot reach the server (no answer, retrying) is "offline" too, not "loading"', () => {
  const base = { hasData: false, isError: false, fetchStatus: 'fetching', online: true };
  assert.equal(S.screenLoadState({ ...base, unreachable: true }), 'offline');
  assert.equal(S.screenLoadState({ ...base, hasData: true, unreachable: true }), 'data');
  assert.equal(S.screenLoadState({ ...base, unreachable: false }), 'loading');
});

check('syncOnlineManager: the app starts with what the phone reports (react-query assumes online until an event)', () => {
  const seen: boolean[] = [];
  const manager = { setOnline: (v: boolean) => void seen.push(v) };
  O.syncOnlineManager(manager, { onLine: false });
  O.syncOnlineManager(manager, { onLine: true });
  O.syncOnlineManager(manager, undefined);
  O.syncOnlineManager(manager, {});
  assert.deepEqual(seen, [false, true, true, true]);
});

check('the app QueryClient takes the phone state at start', () => {
  const src = readFileSync(frontSrc('lib/queryClient.ts'), 'utf8');
  assert.match(src, /syncOnlineManager\(onlineManager, navigator\)/);
});
