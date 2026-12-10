// P41 L2: the REAL Início and Economias of an account with no data under jsdom with a fake server. "Comece por aqui" shows
// while the account, the card, the income or the first expense is missing and goes away by itself; "Não uso cartão" is
// remembered; each button goes to the right registration; an empty Economias has buttons to start. Registered by
// scenarios.mjs, names FU*. Every value is invented.
import assert from 'node:assert/strict';

const HOUSE = 'house-fu-1';
const USER = 'user-fu-1';

export function registerFirstUseScenarios({ B, w, fake, scenario, flush, bodyText, click }) {
  globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };
  let current = null;
  const now = new Date();
  const two = (n) => String(n).padStart(2, '0');
  const today = `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
  const monthKey = today.slice(0, 7);

  const account = (over = {}) => ({ id: 'acc-1', householdId: HOUSE, name: 'Conta Alfa', type: 'CHECKING', isActive: true, balance: 1000, ...over });
  const card = (over = {}) => ({ id: 'card-1', householdId: HOUSE, name: 'Cartão Alfa', type: 'CREDIT', isActive: true, balance: 0, ...over });
  const salary = { id: 'rec-1', householdId: HOUSE, description: 'Salário', amount: 4000, categoryName: 'SALARY', isActive: true };
  const expense = { id: 'tx-1', description: 'Mercado', amount: 80, type: 'EXPENSE', date: today };

  const HOME = {
    month: monthKey, elapsedPercent: 40,
    savings: { savedCents: 0, goalCents: null, accumulatedCents: 0, estimated: false },
    watch: { items: [], categories: [] },
  };
  const OVERVIEW = { summary: { totalIncome: 0, totalExpense: 0 }, cashSummary: { totalIncome: 0, totalExpense: 0 } };
  const FLOW = { currency: 'BRL', period: { from: today, to: today, days: 30 }, startingBalance: 0, days: [], summary: {}, unassignedInvoices: [] };
  const SAVINGS_EMPTY = {
    month: monthKey,
    savings: { savedCents: 0, goalCents: null, accumulatedCents: 0, estimated: false },
    accumulated: { totalCents: 0, goals: { cents: 0, count: 0 }, investments: { cents: 0, estimated: false }, otherAssets: { cents: 0, estimated: false }, debt: null },
    income: { receivedCents: 0, expectedCents: null },
    confirmed: { realizedCents: 0, count: 0, items: [] },
  };

  const serve = (routes = {}) => {
    const answers = { '/dashboard/home': HOME, '/dashboard/overview': OVERVIEW, '/dashboard/cash-flow': FLOW, '/payroll/employments': [], ...routes };
    fake.people = async (method, url) => {
      const answer = answers[url];
      if (method === 'GET' && answer !== undefined) return { status: 200, body: { success: true, data: typeof answer === 'function' ? answer() : answer } };
      throw Object.assign(new Error(`not found: ${url}`), { status: 404 });
    };
  };

  function reset() {
    B.appQueryClient.clear();
    B.onlineManager.setOnline(true);
    globalThis.__currentUser = { uid: USER };
    globalThis.__defaultHousehold = HOUSE;
    globalThis.__accountsPayload = { accounts: [], totals: [] };
    globalThis.__categoriesPayload = [];
    globalThis.__recurringPayload = [];
    globalThis.__transactionsFor = () => ({ data: [], pagination: { nextCursor: null, hasMore: false } });
    globalThis.__translations = undefined;
    w.localStorage.clear();
    fake.calls.length = 0;
  }
  const client = () => new B.QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });

  function Where() {
    const loc = B.useMoneyLocation();
    return B.createElement('output', { 'data-testid': 'where' }, loc.pathname + loc.search);
  }
  async function mount(element, route = '/app') {
    document.body.innerHTML = '<div id="root"></div>';
    const root = B.createRoot(document.getElementById('root'));
    const routes = B.createElement(B.MoneyRoutes, null, B.createElement(B.MoneyRoute, { path: '*', element }));
    await B.act(async () => {
      root.render(B.createElement(B.QueryClientProvider, { client: client() },
        B.createElement(B.MemoryRouter, { initialEntries: [route] }, B.createElement(B.SelectedMonthProvider, null, routes, B.createElement(Where)))));
    });
    current = { root };
    await flush(80);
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
  const byId = (id) => document.querySelector(`[data-testid="${id}"]`);
  const where = () => byId('where')?.textContent;

  /** What the account has: each piece the guide asks about. */
  function have({ accounts = [], recurring = [], expenses = [] } = {}) {
    globalThis.__accountsPayload = { accounts, totals: [] };
    globalThis.__recurringPayload = recurring;
    globalThis.__transactionsFor = (params) => {
      const list = params.type === 'EXPENSE' ? expenses : [];
      return { data: list.slice(0, params.limit ?? list.length), pagination: { nextCursor: null, hasMore: false } };
    };
  }
  const GUIDE = 'home-first-use';
  const step = (id) => byId(`first-use-${id}`);

  // ---- Início ---------------------------------------------------------------------------------------------------
  as('FU1 an account with no data shows "Comece por aqui" with the four steps, each with its button', async () => {
    serve();
    have();
    await mount(B.createElement(B.MobileHome));
    const guide = byId(GUIDE);
    assert.ok(guide, `no "Comece por aqui" on the Início of an empty account: ${bodyText().slice(0, 200)}`);
    assert.match(guide.textContent, /Comece por aqui/);
    for (const id of ['account', 'card', 'income', 'expense']) {
      assert.ok(step(id), `no step ${id}`);
      assert.ok(step(id).querySelector('button'), `step ${id} has no button`);
    }
    assert.ok(byId('first-use-no-card'), 'no "Não uso cartão"');
  });

  as('FU2 with an account, a card, an income and one expense the block is not drawn', async () => {
    serve();
    have({ accounts: [account(), card()], recurring: [salary], expenses: [expense] });
    await mount(B.createElement(B.MobileHome));
    assert.ok(byId('home-block-leftover'), 'the Início did not load');
    assert.equal(byId(GUIDE), null, '"Comece por aqui" shows on an account with everything');
    assert.doesNotMatch(bodyText(), /Comece por aqui/);
  });

  as('FU3 the steps already done are marked and the missing ones keep their button', async () => {
    serve();
    have({ accounts: [account()] });
    await mount(B.createElement(B.MobileHome));
    assert.equal(step('account').getAttribute('data-done'), 'true');
    assert.equal(step('account').querySelector('button'), null, 'a done step still has a button');
    for (const id of ['card', 'income', 'expense']) assert.equal(step(id).getAttribute('data-done'), 'false', `${id} marked done`);
  });

  as('FU4 income counts with an employment, with no recurrence at all', async () => {
    serve({ '/payroll/employments': [{ id: 'emp-1', employer: 'Empresa Alfa' }] });
    have({ accounts: [account(), card()], expenses: [expense] });
    await mount(B.createElement(B.MobileHome));
    assert.equal(byId(GUIDE), null, 'an employment did not count as income');
  });

  as('FU5 "Não uso cartão" finishes the card step and the choice is kept', async () => {
    serve();
    have({ accounts: [account()], recurring: [salary], expenses: [expense] });
    await mount(B.createElement(B.MobileHome));
    assert.ok(byId(GUIDE), 'the block is not there before the choice');
    await click(byId('first-use-no-card'));
    await flush(20);
    assert.equal(byId(GUIDE), null, 'the block stayed after "Não uso cartão"');
    await unmount();
    await mount(B.createElement(B.MobileHome));
    assert.ok(byId('home-block-leftover'), 'the Início did not load again');
    assert.equal(byId(GUIDE), null, 'the choice was not kept');
  });

  as('FU6 each button goes to the right registration', async () => {
    const routes = { account: '/app/accounts?new=1', card: '/app/credit-cards?new=1', income: '/app/income?new=1', expense: '/app/transactions?new=1' };
    for (const [id, to] of Object.entries(routes)) {
      serve();
      have();
      await mount(B.createElement(B.MobileHome));
      await click([...step(id).querySelectorAll('button')].pop()); // the last one is the action (the card step has "Não uso cartão" before it)
      assert.equal(where(), to, `step ${id} went to ${where()}`);
      await unmount();
    }
  });

  as('FU7 while a piece of the answer is missing (the expenses failed) the block is not drawn: it would be a guess', async () => {
    serve();
    have({ accounts: [account(), card()], recurring: [salary] });
    globalThis.__transactionsFor = () => { throw new Error('offline'); };
    await mount(B.createElement(B.MobileHome));
    assert.ok(byId('home-block-leftover'), 'the Início did not load');
    assert.equal(byId(GUIDE), null, '"Comece por aqui" shows without knowing the expenses');
  });

  as('FU8 the savings line of an account with no budget does not promise that the ceiling becomes the goal', async () => {
    serve();
    have({ accounts: [account()] });
    await mount(B.createElement(B.MobileHome));
    const block = byId('home-block-savings');
    assert.ok(block, 'no savings block');
    assert.doesNotMatch(block.textContent, /vira a meta/);
    assert.match(block.textContent, /Sem meta/);
  });

  // ---- Economias ---------------------------------------------------------------------------------------------------
  as('FU9 an empty Economias has buttons to start: a goal and the investments', async () => {
    serve({ '/dashboard/savings': SAVINGS_EMPTY });
    await mount(B.createElement(B.SavingsPage), '/app/savings');
    const empty = byId('savings-empty');
    assert.ok(empty, `no start card on an empty Economias: ${bodyText().slice(0, 200)}`);
    await click(byId('savings-empty-goal'));
    assert.equal(where(), '/app/goals?new=1');
    await unmount();
    serve({ '/dashboard/savings': SAVINGS_EMPTY });
    await mount(B.createElement(B.SavingsPage), '/app/savings');
    await click(byId('savings-empty-invest'));
    assert.equal(where(), '/app/investments');
  });

  as('FU10 an Economias with something saved has no start card', async () => {
    serve({ '/dashboard/savings': { ...SAVINGS_EMPTY, accumulated: { ...SAVINGS_EMPTY.accumulated, investments: { cents: 90000, estimated: false } } } });
    await mount(B.createElement(B.SavingsPage), '/app/savings');
    assert.ok(byId('savings-block-accumulated'), 'Economias did not load');
    assert.equal(byId('savings-empty'), null);
  });
}
