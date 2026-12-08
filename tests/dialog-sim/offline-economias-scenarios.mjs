// The REAL Economias tab (pages/Savings.tsx) and its background prefetch under jsdom, with the app's own QueryClient
// (lib/queryClient.ts), the saved copy (utils/offlineCache.ts) and a fake server. Registered by scenarios.mjs, names OE*.
// Offline = react-query's onlineManager says so (what the Android WebView reports in airplane mode). Every value is invented.
import assert from 'node:assert/strict';

const HOUSE = 'house-sim-1';
const USER = 'user-sim-1';
const SAVINGS = {
  month: '2026-12',
  savings: { savedCents: 150000, goalCents: 200000, accumulatedCents: 1234500, estimated: false },
  accumulated: {
    totalCents: 1234500,
    goals: { cents: 300000, count: 2 },
    investments: { cents: 900000, estimated: false },
    otherAssets: { cents: 34500, estimated: false },
    debt: null,
  },
  income: { receivedCents: 500000, expectedCents: 600000 },
  confirmed: { realizedCents: 0, count: 0, items: [] },
};

export function registerOfflineEconomiasScenarios({ B, w, fake, scenario, flush, bodyText }) {
  let current = null;
  const client = B.appQueryClient;

  const currentMonth = () => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  };

  function reset() {
    client.clear();
    B.staleTracker.reset();
    B.onlineManager.setOnline(true);
    globalThis.__currentUser = { uid: USER };
    globalThis.__defaultHousehold = HOUSE;
    w.localStorage.clear();
    fake.calls.length = 0;
  }

  const savingsCalls = () => fake.calls.filter((c) => c.url === '/dashboard/savings').length;

  /** The saved copy of a previous opening, put back the way the app does at start (restoreSnapshot + staleTracker). */
  function restoreSavedCopy() {
    const Client = client.constructor;
    const writer = new Client({ defaultOptions: { queries: { retry: false } } });
    writer.setQueryData(B.EconomiasKeys.savingsScreenKey(HOUSE, currentMonth()), SAVINGS);
    const storage = w.localStorage;
    const scope = { userId: USER, householdId: HOUSE };
    const opts = { now: Date.now(), buster: 'sim' };
    assert.equal(B.OfflineLogic.saveSnapshot(writer, storage, scope, opts), true);
    assert.equal(B.OfflineLogic.restoreSnapshot(client, storage, scope, opts), true);
    B.staleTracker.markRestored();
  }

  async function mount(element) {
    document.body.innerHTML = '<div id="root"></div>';
    const root = B.createRoot(document.getElementById('root'));
    await B.act(async () => {
      root.render(B.createElement(B.QueryClientProvider, { client }, B.createElement(B.MemoryRouter, null, element)));
    });
    current = { root };
  }
  async function unmount() {
    if (!current) return;
    const { root } = current;
    current = null;
    await B.act(async () => { root.unmount(); });
    document.body.innerHTML = '';
  }
  const as = (name, fn) => scenario(name, async () => {
    reset();
    try { await fn(); } finally { await unmount(); reset(); }
  });

  // The fake server: the savings screen answers; every other read of the tab fails (a plain 404), as an unknown route.
  const serve = (onSavings) => {
    fake.people = async (method, url, params) => {
      if (method === 'GET' && url === '/dashboard/savings') return { status: 200, body: { success: true, data: await onSavings(params) } };
      throw Object.assign(new Error('not found'), { status: 404 });
    };
  };

  as('OE1 offline with nothing saved: the tab says it has no connection, it does not load forever', async () => {
    serve(async () => SAVINGS);
    B.onlineManager.setOnline(false);
    await mount(B.createElement(B.SavingsPage));
    await flush(50);
    const t = bodyText();
    assert.doesNotMatch(t, /Carregando…/, 'still on the endless "Carregando…"');
    assert.match(t, /Sem conexão/);
    assert.ok(document.querySelector('[data-testid="savings-offline"]'), 'no offline state');
    assert.equal(savingsCalls(), 0, 'asked the server while offline');
  });

  as('OE2 offline with the saved copy: the tab shows the saved numbers, without an error', async () => {
    serve(async () => SAVINGS);
    restoreSavedCopy();
    B.onlineManager.setOnline(false);
    await mount(B.createElement(B.SavingsPage));
    await flush(50);
    assert.ok(document.querySelector('[data-testid="savings-total"]'), 'the saved numbers are not shown');
    assert.match(bodyText(), /R\$ 12345\.00/);
    assert.doesNotMatch(bodyText(), /Carregando…|Não foi possível carregar|Sem conexão/);
  });

  as('OE3 online but the refresh fails: the saved numbers stay, the error card does not take their place', async () => {
    serve(async () => { throw Object.assign(new Error('server error'), { status: 500 }); });
    restoreSavedCopy();
    await mount(B.createElement(B.SavingsPage));
    await flush(1600);
    assert.ok(document.querySelector('[data-testid="savings-total"]'), 'the saved numbers vanished');
    assert.equal(document.querySelector('[data-testid="savings-error"]'), null, 'the error card replaced the saved numbers');
  });

  as('OE4 a Sem conexão screen goes back to the data by itself when the network returns', async () => {
    serve(async () => SAVINGS);
    B.onlineManager.setOnline(false);
    await mount(B.createElement(B.SavingsPage));
    await flush(50);
    assert.match(bodyText(), /Sem conexão/);
    await B.act(async () => { B.onlineManager.setOnline(true); });
    await flush(100);
    assert.ok(document.querySelector('[data-testid="savings-total"]'), 'did not load when the network came back');
    assert.doesNotMatch(bodyText(), /Sem conexão/);
  });

  as('OE5 the Economias read is fetched in the background (so it is saved for the next offline opening)', async () => {
    serve(async () => SAVINGS);
    await mount(B.createElement(B.OfflineEconomiasPrefetch));
    await flush(100);
    const asked = fake.calls.filter((c) => c.kind === 'people' && c.url === '/dashboard/savings');
    assert.equal(asked.length, 1, `asked ${asked.length} times`);
    assert.equal(asked[0].payload.householdId, HOUSE);
    assert.equal(asked[0].payload.month, currentMonth());
    assert.deepEqual(client.getQueryData(B.EconomiasKeys.savingsScreenKey(HOUSE, currentMonth())), SAVINGS);
    // and it is the kind of key that is saved
    assert.equal(B.OfflineLogic.shouldPersistQuery(B.EconomiasKeys.savingsScreenKey(HOUSE, currentMonth()), HOUSE), true);
  });

  as('OE6 no background fetch while the screens still show the saved copy, offline, or without a household', async () => {
    serve(async () => SAVINGS);
    restoreSavedCopy();
    client.removeQueries({ queryKey: ['dashboard', 'savings'] });
    await mount(B.createElement(B.OfflineEconomiasPrefetch));
    await flush(50);
    assert.equal(fake.calls.filter((c) => c.url === '/dashboard/savings').length, 0, 'fetched while stale');
    await unmount();
    reset();
    B.onlineManager.setOnline(false);
    await mount(B.createElement(B.OfflineEconomiasPrefetch));
    await flush(50);
    assert.equal(savingsCalls(), 0, 'fetched while offline');
    await unmount();
    reset();
    globalThis.__defaultHousehold = undefined;
    await mount(B.createElement(B.OfflineEconomiasPrefetch));
    await flush(50);
    assert.equal(savingsCalls(), 0, 'fetched without a household');
  });

  as('OE7 online but the server cannot be reached (no answer, retrying): the tab says so, it does not sit on "Carregando…"', async () => {
    fake.people = async () => { throw Object.assign(new Error('Network error'), { name: 'NetworkError' }); };
    await mount(B.createElement(B.SavingsPage));
    await flush(200);
    assert.doesNotMatch(bodyText(), /Carregando…/);
    assert.ok(document.querySelector('[data-testid="savings-offline"]'), 'no offline state');
  });
}
