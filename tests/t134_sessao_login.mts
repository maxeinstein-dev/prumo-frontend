import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { readFileSync } from 'node:fs';
import { check, checkAsync, frontSrc } from './harness.mts';

// P35 L1: session and household. Invented data only.
console.log('\n[sessao] household of the user, 401, logout keys, "Sair" without stopping');

class MemoryStorage {
  private m = new Map<string, string>();
  get length() { return this.m.size; }
  key(i: number) { return [...this.m.keys()][i] ?? null; }
  getItem(k: string) { return this.m.has(k) ? (this.m.get(k) as string) : null; }
  setItem(k: string, v: string) { this.m.set(k, String(v)); }
  removeItem(k: string) { this.m.delete(k); }
  clear() { this.m.clear(); }
}
const storage = new MemoryStorage();
const assigned: string[] = [];
Object.assign(globalThis, { localStorage: storage, window: { location: { pathname: '/app', assign: (u: string) => assigned.push(u) } } });

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const load = async (rel: string): Promise<any> => import(pathToFileURL(frontSrc(rel)).href);
const hs = await load('utils/householdStorage.ts');
const session = await load('utils/localSession.ts');
const keys = await load('utils/sessionKeys.ts');
const end = await load('utils/sessionEnd.ts');
const leave = await load('utils/signOutFlow.ts');

const seedAccount = () => {
  storage.clear();
  const data: Record<string, string> = {
    prumo_token: 'jwt-a', prumo_user: '{"id":"u1","email":"a@example.com"}', user_data: '{"id":"u1"}', user_data_timestamp: '1',
    household_id: '{"id":"hh-a","name":"Casa A","timestamp":1}', household_id_timestamp: '1',
    prumo_offline_cache: '{"v":1,"state":{"queries":[{"balance":123}]}}', 'prumo.maxfin.accounts': '{"hh-a":["x"]}',
    'prumo.addSheet.recent.hh-a.EXPENSE.category': '["c1"]',
    recurringTransactionsHelpSeen: 'true', accountsHelpSeen: 'true', monthlyRecapLastShown: '2026-11',
    theme: 'dark', 'theme-chosen': '1', prumo_locale: 'en', prumo_auth_mode: 'local',
    'prumo.liveUpdate.seenVersion': '9', 'demo-blur-enabled': 'true',
  };
  for (const [k, v] of Object.entries(data)) storage.setItem(k, v);
};
const ACCOUNT_KEYS = ['prumo_token', 'prumo_user', 'user_data', 'user_data_timestamp', 'household_id', 'household_id_timestamp', 'prumo_offline_cache', 'prumo.maxfin.accounts', 'prumo.addSheet.recent.hh-a.EXPENSE.category'];
const KEPT_KEYS = ['recurringTransactionsHelpSeen', 'accountsHelpSeen', 'monthlyRecapLastShown', 'theme', 'theme-chosen', 'prumo_locale', 'prumo_auth_mode', 'prumo.liveUpdate.seenVersion', 'demo-blur-enabled'];

check("entering: a stored household that is not the user's is replaced by the user's first (oldest) household", () => {
  const stored = { id: 'hh-other', name: 'Casa de outra conta', timestamp: 1 };
  const mine = [
    { id: 'hh-2', name: 'Segunda', role: 'EDITOR', createdAt: '2026-05-01T00:00:00Z' },
    { id: 'hh-1', name: 'Primeira', role: 'OWNER', createdAt: '2026-01-01T00:00:00Z' },
  ];
  const pick = hs.pickHousehold(stored, mine, true);
  assert.equal(pick.id, 'hh-1');
  assert.equal(pick.replacesStored, true);
});

check('entering: a stored household of the user is kept; while the list is not settled the stored one is used', () => {
  const mine = [{ id: 'hh-1', name: 'A', role: 'OWNER' }, { id: 'hh-2', name: 'B', role: 'OWNER' }];
  const own = hs.pickHousehold({ id: 'hh-2', timestamp: 1 }, mine, true);
  assert.equal(own.id, 'hh-2');
  assert.equal(own.replacesStored, false);
  const waiting = hs.pickHousehold({ id: 'hh-x', timestamp: 1 }, mine, false);
  assert.equal(waiting.id, 'hh-x');
  assert.equal(waiting.replacesStored, false);
  const none = hs.pickHousehold(null, mine, true);
  assert.equal(none.id, 'hh-1');
});

check('entering with an empty list never drops the stored household', () => {
  assert.equal(hs.pickHousehold({ id: 'hh-x', timestamp: 1 }, [], true).id, 'hh-x');
});

check('a 401 clears token, user and household (and the saved copy of the data)', () => {
  seedAccount();
  assigned.length = 0;
  session.endExpiredLocalSession();
  for (const k of ['prumo_token', 'prumo_user', 'household_id', 'household_id_timestamp', 'user_data', 'prumo_offline_cache']) assert.equal(storage.getItem(k), null, k);
  assert.deepEqual(assigned, ['/login']);
  for (const k of KEPT_KEYS) assert.notEqual(storage.getItem(k), null, `${k} must stay`);
});

check('signing in as another user drops what the previous user left; the same user keeps it', () => {
  seedAccount();
  session.clearSessionIfOtherUser(storage, 'u2');
  for (const k of ACCOUNT_KEYS) assert.equal(storage.getItem(k), null, k);
  for (const k of KEPT_KEYS) assert.notEqual(storage.getItem(k), null, `${k} must stay`);
  seedAccount();
  session.clearSessionIfOtherUser(storage, 'u1');
  assert.notEqual(storage.getItem('household_id'), null);
});

check('clearSessionStorage removes the account keys and keeps "seen" marks and preferences', () => {
  seedAccount();
  keys.clearSessionStorage(storage);
  for (const k of ACCOUNT_KEYS) assert.equal(storage.getItem(k), null, k);
  for (const k of KEPT_KEYS) assert.notEqual(storage.getItem(k), null, `${k} must stay`);
});

check('every key of the list is still written by the source (the list does not rot)', () => {
  const all = ['hooks/api/useUsers.ts', 'utils/householdStorage.ts', 'utils/localToken.ts', 'utils/localSession.ts', 'utils/offlineCache.ts',
    'hooks/api/useImportMaxFin.ts', 'hooks/api/usePeople.ts', 'utils/defaultSplit.ts', 'utils/addSheet.ts'].map((f) => readFileSync(frontSrc(f), 'utf8')).join('\n');
  for (const k of keys.SESSION_STORAGE_KEYS) assert.ok(all.includes(`'${k}'`), `${k} not found in the source`);
  for (const p of keys.SESSION_STORAGE_KEY_PREFIXES) assert.ok(all.includes(p), `${p} not found in the source`);
});

const deps = (over: Record<string, unknown> = {}) => {
  const calls: string[] = [];
  return {
    calls,
    deps: {
      storage,
      clearQueryCache: () => { calls.push('queries'); },
      clearHttpCaches: async () => { calls.push('http'); },
      firebaseSignOut: async () => { calls.push('firebase'); },
      forgetUser: () => { calls.push('user'); },
      ...over,
    },
  };
};

await checkAsync('logout: erases the token and the offline copy and keeps marks and preferences', async () => {
  seedAccount();
  const d = deps();
  await end.endSession(d.deps);
  assert.equal(storage.getItem('prumo_token'), null);
  assert.equal(storage.getItem('prumo_offline_cache'), null);
  assert.equal(storage.getItem('household_id'), null);
  for (const k of KEPT_KEYS) assert.notEqual(storage.getItem(k), null, `${k} must stay`);
  assert.ok(d.calls.includes('user'));
});

await checkAsync('logout: when Firebase throws, the rest still happens and the user is forgotten', async () => {
  seedAccount();
  const d = deps({ firebaseSignOut: async () => { throw new Error('auth/network-request-failed'); } });
  await end.endSession(d.deps);
  assert.equal(storage.getItem('prumo_token'), null);
  assert.ok(d.calls.includes('user'), 'the signed-in user must be forgotten, or /login bounces back to /app');
});

await checkAsync('logout: forgets the signed-in user even in local mode (no Firebase step)', async () => {
  seedAccount();
  const d = deps({ firebaseSignOut: null });
  await end.endSession(d.deps);
  assert.deepEqual(d.calls.filter((c) => c === 'user'), ['user']);
});

await checkAsync('"Sair" with a logout that throws still goes to /login', async () => {
  const went: string[] = [];
  await leave.signOutAndLeave(async () => { throw new Error('boom'); }, () => went.push('/login'));
  assert.deepEqual(went, ['/login']);
  const ok: string[] = [];
  await leave.signOutAndLeave(async () => {}, () => ok.push('/login'));
  assert.deepEqual(ok, ['/login']);
});

check('the screens use the helpers (Layout and the verification modal leave through signOutAndLeave)', () => {
  assert.match(readFileSync(frontSrc('components/Layout.tsx'), 'utf8'), /signOutAndLeave\(/);
  assert.match(readFileSync(frontSrc('components/VerificationModal.tsx'), 'utf8'), /signOutAndLeave\(/);
  assert.match(readFileSync(frontSrc('context/AuthContext.tsx'), 'utf8'), /endSession\(/);
  assert.match(readFileSync(frontSrc('hooks/useDefaultHousehold.ts'), 'utf8'), /pickHousehold\(/);
});
