import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { checkAsync, check, frontSrc } from './harness.mts';
import { QueryClient } from '@tanstack/react-query';

// Últimos dados conhecidos enquanto a API acorda (cold start). Lógica de utils/offlineCache.ts, com o QueryClient de verdade.
// OFFLINE_CACHE_MODULE aponta para uma cópia alterada do módulo (sabotagem).
const modPath = process.env.OFFLINE_CACHE_MODULE || frontSrc('utils/offlineCache.ts');
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const O: any = await import(pathToFileURL(modPath).href);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const A: any = await import(pathToFileURL(process.env.API_ANSWER_MODULE || frontSrc('utils/apiAnswer.ts')).href);

console.log('\n[cache offline] utils/offlineCache.ts');

const HOUSE_A = 'house-a';
const HOUSE_B = 'house-b';
const USER_1 = 'user-1';
const NOW = Date.UTC(2026, 0, 10, 12, 0, 0);
const OPTS = { now: NOW, buster: '1.0.0' };

function memoryStorage() {
  const map = new Map<string, string>();
  return {
    map,
    getItem: (k: string) => (map.has(k) ? map.get(k)! : null),
    setItem: (k: string, v: string) => void map.set(k, v),
    removeItem: (k: string) => void map.delete(k),
  };
}

const client = () => new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 5 * 60 * 1000 } } });

/** A client with data of two households, user-level data and things that must never be cached. */
async function filledClient(): Promise<QueryClient> {
  const c = client();
  await c.fetchQuery({ queryKey: ['auth', 'me'], queryFn: async () => ({ id: USER_1, email: 'pessoa@exemplo.test' }) });
  await c.fetchQuery({ queryKey: ['households'], queryFn: async () => [{ id: HOUSE_A, name: 'Casa A' }] });
  await c.fetchQuery({ queryKey: ['dashboard', 'home', HOUSE_A, '2026-01'], queryFn: async () => ({ saldo: 123.45 }) });
  await c.fetchQuery({ queryKey: ['transactions', 'list', { householdId: HOUSE_A, month: '2026-01' }], queryFn: async () => ({ data: [{ id: 't1' }] }) });
  await c.fetchQuery({ queryKey: ['dashboard', 'home', HOUSE_B, '2026-01'], queryFn: async () => ({ saldo: 999.99 }) });
  await c.fetchQuery({ queryKey: ['devices'], queryFn: async () => [{ id: 'd1' }] });
  await c.fetchQuery({ queryKey: ['open-finance', 'balances', HOUSE_A], queryFn: async () => [{ id: 'b1' }] });
  await c.fetchQuery({ queryKey: ['captures', 'study', HOUSE_A], queryFn: async () => ({ connectToken: 'tok-secret-1' }) });
  await c.fetchQuery({ queryKey: ['users', 'me', 'referral-code'], queryFn: async () => ({ code: 'REF' }) });
  await c.fetchQuery({ queryKey: ['transactions', 'broken', HOUSE_A], queryFn: async () => { throw new Error('boom'); } }).catch(() => {});
  return c;
}

await checkAsync('save then restore brings back the last data of the same user and household', async () => {
  const storage = memoryStorage();
  const a = await filledClient();
  assert.equal(O.saveSnapshot(a, storage, { userId: USER_1, householdId: HOUSE_A }, OPTS), true);
  const b = client();
  assert.equal(O.restoreSnapshot(b, storage, { userId: USER_1, householdId: HOUSE_A }, { ...OPTS, now: NOW + 60_000 }), true);
  assert.deepEqual(b.getQueryData(['dashboard', 'home', HOUSE_A, '2026-01']), { saldo: 123.45 });
  assert.deepEqual(b.getQueryData(['transactions', 'list', { householdId: HOUSE_A, month: '2026-01' }]), { data: [{ id: 't1' }] });
  assert.deepEqual(b.getQueryData(['auth', 'me']), { id: USER_1, email: 'pessoa@exemplo.test' });
  assert.deepEqual(b.getQueryData(['households']), [{ id: HOUSE_A, name: 'Casa A' }]);
});

await checkAsync('restored data is stale at once, so the screens ask the API again (even within staleTime)', async () => {
  const storage = memoryStorage();
  O.saveSnapshot(await filledClient(), storage, { userId: USER_1, householdId: HOUSE_A }, OPTS);
  const b = client();
  O.restoreSnapshot(b, storage, { userId: USER_1, householdId: HOUSE_A }, { ...OPTS, now: NOW + 1000 });
  const q = b.getQueryCache().find({ queryKey: ['dashboard', 'home', HOUSE_A, '2026-01'] })!;
  assert.equal(q.isStale(), true);
});

await checkAsync('the other household never goes into the snapshot', async () => {
  const storage = memoryStorage();
  O.saveSnapshot(await filledClient(), storage, { userId: USER_1, householdId: HOUSE_A }, OPTS);
  const raw = storage.getItem(O.OFFLINE_CACHE_KEY)!;
  assert.ok(!raw.includes(HOUSE_B), 'snapshot mentions the other household');
  assert.ok(!raw.includes('999.99'));
});

await checkAsync('a snapshot of another household or another user is not restored, and is dropped', async () => {
  const storage = memoryStorage();
  O.saveSnapshot(await filledClient(), storage, { userId: USER_1, householdId: HOUSE_A }, OPTS);
  const b = client();
  assert.equal(O.restoreSnapshot(b, storage, { userId: USER_1, householdId: HOUSE_B }, OPTS), false);
  assert.equal(b.getQueryData(['dashboard', 'home', HOUSE_A, '2026-01']), undefined);
  assert.equal(b.getQueryData(['auth', 'me']), undefined);
  assert.equal(storage.getItem(O.OFFLINE_CACHE_KEY), null);

  O.saveSnapshot(await filledClient(), storage, { userId: USER_1, householdId: HOUSE_A }, OPTS);
  const c = client();
  assert.equal(O.restoreSnapshot(c, storage, { userId: 'user-2', householdId: HOUSE_A }, OPTS), false);
  assert.equal(c.getQueryData(['auth', 'me']), undefined);
});

await checkAsync('an old snapshot (past maxAge) or one of another app version is not restored', async () => {
  const storage = memoryStorage();
  const scope = { userId: USER_1, householdId: HOUSE_A };
  O.saveSnapshot(await filledClient(), storage, scope, OPTS);
  assert.equal(O.restoreSnapshot(client(), storage, scope, { ...OPTS, now: NOW + O.OFFLINE_CACHE_MAX_AGE_MS + 1 }), false);
  assert.equal(storage.getItem(O.OFFLINE_CACHE_KEY), null);

  O.saveSnapshot(await filledClient(), storage, scope, OPTS);
  assert.equal(O.restoreSnapshot(client(), storage, scope, { ...OPTS, buster: '1.0.1' }), false);
});

await checkAsync('no token, device or Open Finance data goes into the snapshot, nor failed requests', async () => {
  const storage = memoryStorage();
  O.saveSnapshot(await filledClient(), storage, { userId: USER_1, householdId: HOUSE_A }, OPTS);
  const raw = storage.getItem(O.OFFLINE_CACHE_KEY)!;
  assert.ok(!/token/i.test(raw), 'snapshot has a token');
  assert.ok(!raw.includes('"devices"'));
  assert.ok(!raw.includes('open-finance'));
  assert.ok(!raw.includes('referral-code'));
  assert.ok(!raw.includes('broken'));
});

await checkAsync('data whose refetch failed is still the last known data: saved, and restored as data', async () => {
  const storage = memoryStorage();
  const a = client();
  const key = ['dashboard', 'home', HOUSE_A, '2026-01'];
  await a.fetchQuery({ queryKey: key, queryFn: async () => ({ saldo: 42 }) });
  await a.fetchQuery({ queryKey: key, staleTime: 0, queryFn: async () => { throw new Error('down'); } }).catch(() => {});
  assert.equal(a.getQueryCache().find({ queryKey: key })!.state.status, 'error');
  O.saveSnapshot(a, storage, { userId: USER_1, householdId: HOUSE_A }, OPTS);
  const b = client();
  assert.equal(O.restoreSnapshot(b, storage, { userId: USER_1, householdId: HOUSE_A }, OPTS), true);
  assert.deepEqual(b.getQueryData(key), { saldo: 42 });
  assert.equal(b.getQueryCache().find({ queryKey: key })!.state.status, 'success');
});

check('shouldPersistQuery: only keys of the current household and the user-level reads', () => {
  assert.equal(O.shouldPersistQuery(['dashboard', 'home', HOUSE_A, '2026-01'], HOUSE_A), true);
  assert.equal(O.shouldPersistQuery(['transactions', 'list', { householdId: HOUSE_A }], HOUSE_A), true);
  assert.equal(O.shouldPersistQuery(['accounts', { householdId: HOUSE_A }], HOUSE_A), true);
  assert.equal(O.shouldPersistQuery(['dashboard', 'home', HOUSE_B, '2026-01'], HOUSE_A), false);
  assert.equal(O.shouldPersistQuery(['accounts', 'acc-1'], HOUSE_A), false);
  assert.equal(O.shouldPersistQuery(['auth', 'me'], HOUSE_A), true);
  assert.equal(O.shouldPersistQuery(['households'], HOUSE_A), true);
  assert.equal(O.shouldPersistQuery(['users', 'me'], HOUSE_A), true);
  assert.equal(O.shouldPersistQuery(['devices'], HOUSE_A), false);
  assert.equal(O.shouldPersistQuery(['open-finance', 'cards', HOUSE_A], HOUSE_A), false);
});

check('hasSecretField finds token, secret and password at any depth', () => {
  assert.equal(O.hasSecretField({ a: [{ b: { accessToken: 'x' } }] }), true);
  assert.equal(O.hasSecretField({ password: 'x' }), true);
  assert.equal(O.hasSecretField({ clientSecret: 'x' }), true);
  assert.equal(O.hasSecretField({ name: 'token de exemplo', items: [1, 2] }), false);
});

await checkAsync('without a household or a user nothing is written; clearSnapshot removes it', async () => {
  const storage = memoryStorage();
  const a = await filledClient();
  assert.equal(O.saveSnapshot(a, storage, null, OPTS), false);
  assert.equal(O.saveSnapshot(a, storage, { userId: USER_1, householdId: '' }, OPTS), false);
  assert.equal(storage.getItem(O.OFFLINE_CACHE_KEY), null);
  O.saveSnapshot(a, storage, { userId: USER_1, householdId: HOUSE_A }, OPTS);
  O.clearSnapshot(storage);
  assert.equal(storage.getItem(O.OFFLINE_CACHE_KEY), null);
});

await checkAsync('a full storage does not break the app', async () => {
  const storage = { ...memoryStorage(), setItem: () => { throw new Error('QuotaExceededError'); } };
  assert.equal(O.saveSnapshot(await filledClient(), storage, { userId: USER_1, householdId: HOUSE_A }, OPTS), false);
  assert.equal(O.restoreSnapshot(client(), { getItem: () => '{not json', setItem() {}, removeItem() {} }, { userId: USER_1, householdId: HOUSE_A }, OPTS), false);
});

await checkAsync('stale tracker: stale after a restore until the API itself answers (a query success is not enough)', async () => {
  const storage = memoryStorage();
  O.saveSnapshot(await filledClient(), storage, { userId: USER_1, householdId: HOUSE_A }, OPTS);
  const b = client();
  const tracker = O.createStaleTracker();
  assert.equal(tracker.isStale(), false, 'nothing restored yet');
  O.restoreSnapshot(b, storage, { userId: USER_1, householdId: HOUSE_A }, OPTS);
  tracker.markRestored();
  assert.equal(tracker.isStale(), true);
  let calls = 0;
  const off = tracker.subscribe(() => { calls += 1; });
  b.setQueryData(['dashboard', 'home', HOUSE_A, '2026-01'], { saldo: 1 });
  // A query whose function swallows the network error and answers a default "succeeds" without the API.
  await b.fetchQuery({ queryKey: ['households', 'invites', 'pending'], queryFn: async () => [] });
  assert.equal(tracker.isStale(), true, 'a query success does not mean the API answered');
  tracker.apiAnswered();
  assert.equal(tracker.isStale(), false);
  assert.equal(calls, 1);
  off();
});

check('only a real answer of the backend counts: 2xx, 4xx and 500 yes; no answer or 502/503/504 (waking up) no', () => {
  assert.equal(A.isServerAnswer(200), true);
  assert.equal(A.isServerAnswer(204), true);
  assert.equal(A.isServerAnswer(401), true);
  assert.equal(A.isServerAnswer(404), true);
  assert.equal(A.isServerAnswer(500), true);
  assert.equal(A.isServerAnswer(502), false);
  assert.equal(A.isServerAnswer(503), false);
  assert.equal(A.isServerAnswer(504), false);
  assert.equal(A.isServerAnswer(0), false);
  const seen: number[] = [];
  const off = A.onApiAnswer(() => seen.push(1));
  A.notifyApiAnswer(503);
  A.notifyApiAnswer(200);
  off();
  A.notifyApiAnswer(200);
  assert.equal(seen.length, 1);
});

check('staleAwareRetry: keeps trying a waking-up API while the data is stale; otherwise retries once', () => {
  const tracker = O.createStaleTracker();
  const retry = O.staleAwareRetry(tracker);
  const network = Object.assign(new Error('sem resposta'), { name: 'NetworkError' });
  const gateway = Object.assign(new Error('503'), { status: 503 });
  const badRequest = Object.assign(new Error('400'), { status: 400 });
  assert.equal(retry(0, network), true);
  assert.equal(retry(1, network), false, 'not stale: the usual single retry');
  tracker.markRestored();
  assert.equal(retry(8, network), true);
  assert.equal(retry(8, gateway), true);
  assert.equal(retry(1, badRequest), false, 'a real error of the API is not retried forever');
  assert.equal(retry(0, badRequest), true);
});

await checkAsync('restored data never turns into an error while the API wakes up, and is replaced when it answers', async () => {
  const storage = memoryStorage();
  O.saveSnapshot(await filledClient(), storage, { userId: USER_1, householdId: HOUSE_A }, OPTS);
  const tracker = O.createStaleTracker();
  const b = new QueryClient({ defaultOptions: { queries: { retry: O.staleAwareRetry(tracker), retryDelay: 1 } } });
  O.restoreSnapshot(b, storage, { userId: USER_1, householdId: HOUSE_A }, OPTS);
  tracker.markRestored();
  const key = ['dashboard', 'home', HOUSE_A, '2026-01'];
  const statuses: string[] = [];
  const off = b.getQueryCache().subscribe((e) => { if (e.query.queryKey[2] === HOUSE_A && e.query.queryKey[0] === 'dashboard') statuses.push(e.query.state.status); });
  let attempts = 0;
  await b.fetchQuery({
    queryKey: key,
    staleTime: 0,
    queryFn: async () => {
      attempts += 1;
      if (attempts < 4) throw Object.assign(new Error('sem resposta'), { name: 'NetworkError' });
      tracker.apiAnswered();
      return { saldo: 7 };
    },
  });
  off();
  assert.equal(attempts, 4);
  assert.ok(!statuses.includes('error'), `went through error: ${statuses.join(',')}`);
  assert.deepEqual(b.getQueryData(key), { saldo: 7 });
});

await checkAsync('writes are refused while the data is stale, without calling the API and without faking success', async () => {
  const tracker = O.createStaleTracker();
  const guarded = new QueryClient({ mutationCache: O.createGuardedMutationCache(tracker) });
  tracker.markRestored();
  let called = 0;
  const m = guarded.getMutationCache().build(guarded, { mutationFn: async () => { called += 1; return 'ok'; } });
  await assert.rejects(() => m.execute(undefined), (e: Error) => e.message === O.OFFLINE_WRITE_BLOCKED_MESSAGE);
  assert.equal(called, 0);
  assert.equal(m.state.status, 'error');

  const allowed = guarded.getMutationCache().build(guarded, { mutationFn: async () => 'ok', meta: { allowWhileStale: true } });
  assert.equal(await allowed.execute(undefined), 'ok');

  tracker.apiAnswered();
  const after = guarded.getMutationCache().build(guarded, { mutationFn: async () => { called += 1; return 'ok'; } });
  assert.equal(await after.execute(undefined), 'ok');
  assert.equal(called, 1);
});

await checkAsync('startPersisting saves after changes and stop() drops a pending save (logout)', async () => {
  const storage = memoryStorage();
  const a = client();
  const scope = { userId: USER_1, householdId: HOUSE_A };
  const stop = O.startPersisting(a, storage, () => scope, { buster: '1.0.0', delayMs: 10 });
  await a.fetchQuery({ queryKey: ['dashboard', 'home', HOUSE_A, '2026-01'], queryFn: async () => ({ saldo: 5 }) });
  await new Promise((r) => setTimeout(r, 40));
  assert.ok(storage.getItem(O.OFFLINE_CACHE_KEY)?.includes('"saldo":5'));

  O.clearSnapshot(storage);
  await a.fetchQuery({ queryKey: ['dashboard', 'home', HOUSE_A, '2026-02'], queryFn: async () => ({ saldo: 6 }) });
  stop(); // the scope is still there: only stop() keeps the pending save from writing
  a.clear();
  await new Promise((r) => setTimeout(r, 40));
  assert.equal(storage.getItem(O.OFFLINE_CACHE_KEY), null);
});

check('stale tracker: reset() (logout) ends the stale state and tells the listeners', () => {
  const tracker = O.createStaleTracker();
  tracker.markRestored();
  let calls = 0;
  tracker.subscribe(() => { calls += 1; });
  tracker.reset();
  assert.equal(tracker.isStale(), false);
  assert.equal(calls, 1);
});

check('the notice is short and in Portuguese', () => {
  assert.match(O.OFFLINE_NOTICE_TEXT, /desatualizad/);
  assert.match(O.OFFLINE_NOTICE_TEXT, /nada é salvo/i, 'the notice says writes wait for the server');
  assert.match(O.OFFLINE_WRITE_BLOCKED_MESSAGE, /servidor/);
});

check('staleAwareRetry gives up after OFFLINE_RETRY_LIMIT_MS: a screen with no saved copy then shows its error', () => {
  let clock = 1_000_000;
  const tracker = O.createStaleTracker(() => clock);
  const retry = O.staleAwareRetry(tracker);
  const network = Object.assign(new Error('sem resposta'), { name: 'NetworkError' });
  tracker.markRestored();
  clock += O.OFFLINE_RETRY_LIMIT_MS - 1000;
  assert.equal(retry(6, network), true, 'still within the limit');
  clock += 2000;
  assert.equal(retry(6, network), false, 'past the limit: the usual rule');
  assert.equal(tracker.isStale(), true, 'the notice stays: the data is still the saved copy');
  assert.ok(O.OFFLINE_RETRY_LIMIT_MS >= 60_000 && O.OFFLINE_RETRY_LIMIT_MS <= 120_000);
});

// Data on screen wins over a failed refetch (utils/loadFailure.ts): otherwise the time limit above would swap the saved
// data of the Home and of the cards for an error. Structural guard on the two screens the app opens most.
await checkAsync('Home and Cartões show an error only when there is no data (isLoadFailure), never on isError alone', async () => {
  const fs = await import('node:fs');
  const home = fs.readFileSync(frontSrc('components/home/MobileHome.tsx'), 'utf8');
  assert.deepEqual(home.match(/\b\w+\.isError\b/g) ?? [], [], 'MobileHome reads isError directly');
  const cards = fs.readFileSync(frontSrc('components/credit-cards/MobileCreditCards.tsx'), 'utf8');
  assert.deepEqual(cards.match(/\b\w+\.isError\b/g) ?? [], [], 'MobileCreditCards reads isError directly');
});

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const P: any = await import(pathToFileURL(process.env.OFFLINE_PREFETCH_MODULE || frontSrc('utils/offlinePrefetch.ts')).href);

check('cardPrefetchPlan: each card gets the invoices the Cartões screen opens, so they are saved even unvisited', () => {
  const plan = P.cardPrefetchPlan(
    [
      { id: 'card-1', type: 'CREDIT', closingDay: 5, dueDay: 12 },
      { id: 'card-2', type: 'CREDIT', closingDay: 1, dueDay: 8 },
      { id: 'card-3', type: 'CREDIT', closingDay: null, dueDay: 20 },
      { id: 'acc-1', type: 'CHECKING' },
      { type: 'CREDIT', closingDay: 5 },
    ],
    '2026-12-03',
  );
  const of = (id: string) => plan.filter((p: { accountId: string }) => p.accountId === id);
  assert.deepEqual(of('card-1'), [
    // The open invoice, one before and one after (same reach back and forward).
    { kind: 'invoice', accountId: 'card-1', month: '2026-12', limit: 25 },
    { kind: 'invoice', accountId: 'card-1', month: '2026-11', limit: 25 },
    { kind: 'invoice', accountId: 'card-1', month: '2027-01', limit: 25 },
    // The two peeks the screen reads to pick the invoice it opens; without them it would wait offline.
    { kind: 'invoice', accountId: 'card-1', month: '2026-11', limit: 1 },
    { kind: 'invoice', accountId: 'card-1', month: '2026-10', limit: 1 },
    { kind: 'commitment', accountId: 'card-1', months: 6 },
  ]);
  assert.equal(of('card-2')[0].month, '2027-01', 'closed on day 1: the open invoice is next month');
  assert.equal(of('card-3')[0].month, '2026-12', 'no closing day: due day 20 - 7 = 13');
  assert.equal(of('acc-1').length, 0);
  assert.equal(plan.length, 18);
});

check('openingInvoicePrefetch: the invoice the screen will open, when it is outside before/open/after', () => {
  const card = { id: 'card-1', type: 'CREDIT', closingDay: 5, dueDay: 12 };
  // Open invoice 2026-12; 2026-10 closed and still owed: the screen opens it first.
  const owed = (key: string) => (key === '2026-10' ? { state: 'closed', debtTotal: 80 } : { state: 'paid' });
  assert.deepEqual(P.openingInvoicePrefetch(card, '2026-12-03', owed), { kind: 'invoice', accountId: 'card-1', month: '2026-10', limit: 25 });
  // 2026-11 owed: already in the plan (one before).
  const owedNov = (key: string) => (key === '2026-11' ? { state: 'closed', debtTotal: 80 } : { state: 'paid' });
  assert.equal(P.openingInvoicePrefetch(card, '2026-12-03', owedNov), null);
  // Everything paid: the open invoice, already in the plan.
  assert.equal(P.openingInvoicePrefetch(card, '2026-12-03', () => ({ state: 'paid' })), null);
  assert.equal(P.openingInvoicePrefetch({ id: 'acc', type: 'CHECKING' }, '2026-12-03', owed), null);
});
