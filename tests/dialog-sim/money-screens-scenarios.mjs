// P36 L4: the REAL Início, Economias, Cartões (mobile) and Patrimônio under jsdom with a fake server. One definition of
// money on every screen: the total in the accounts on the Início, "Sobra do mês" with its math, "Economias ›" opening
// Economias, the Patrimônio row, and the same card debt ("fatura de <mês> R$ X · dívida total R$ Y") in the three
// screens. Registered by scenarios.mjs, names MS*. Every value is invented.
import assert from 'node:assert/strict';

const HOUSE = 'house-ms-1';
const USER = 'user-ms-1';
const MONTHS_PT = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

export function registerMoneyScreensScenarios({ B, w, fake, scenario, flush, bodyText, click }) {
  // The Patrimônio chart measures its box.
  globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };
  let current = null;
  const now = new Date();
  const two = (n) => String(n).padStart(2, '0');
  const today = `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
  const monthKey = today.slice(0, 7);
  const monthName = MONTHS_PT[now.getMonth()];

  // The household's card debt as the server's money definitions send it (cents): invoice 300.00 of a 1500.00 debt.
  const CARD_DEBT = {
    totalCents: 150000,
    currentInvoiceCents: 30000,
    currentInvoiceAmountCents: 40000,
    previousOpenCents: 0,
    installmentInvoices: 4,
    lastMonth: '2027-03',
    cards: [
      { accountId: 'card-a', name: 'Cartão Alfa', totalCents: 100000, currentInvoiceCents: 20000 },
      { accountId: 'card-b', name: 'Cartão Beta', totalCents: 50000, currentInvoiceCents: 10000 },
    ],
  };
  const DEBT_LINE = `Fatura de ${monthName} R$ 300.00 · dívida total R$ 1500.00`;

  const ACCOUNTS = [
    { id: 'acc-1', householdId: HOUSE, name: 'Conta Alfa', type: 'CHECKING', isActive: true, balance: 1000 },
    { id: 'acc-2', householdId: HOUSE, name: 'Conta Beta', type: 'CHECKING', isActive: true, balance: 2000 },
    // the old front sums the balances of the cash accounts it lists (3000.00): the server's number below is the truth
  ];
  const HOME = (over = {}) => ({
    month: monthKey,
    elapsedPercent: 40,
    savings: { savedCents: 20000, goalCents: 42000, accumulatedCents: 1200000, estimated: false },
    watch: { items: [], categories: [] },
    moneyInAccountsCents: 1234500,
    cardDebt: CARD_DEBT,
    ...over,
  });
  const OVERVIEW = { summary: { totalIncome: 5000, totalExpense: 2500 }, cashSummary: { totalIncome: 4000, totalExpense: 2500 } };
  const FLOW = {
    currency: 'BRL',
    period: { from: today, to: today, days: 30 },
    startingBalance: 0,
    days: [{ date: today, balance: 0, net: 0, hasEvents: true, events: [{ source: 'recurrence', date: today, amount: -500, description: 'Aluguel', overdue: false }] }],
    summary: {},
    unassignedInvoices: [],
  };
  const SAVINGS = (over = {}) => ({
    month: monthKey,
    savings: { savedCents: 150000, goalCents: 200000, accumulatedCents: 1234500, estimated: false },
    accumulated: {
      totalCents: 1234500,
      goals: { cents: 300000, count: 2 },
      investments: { cents: 900000, estimated: false },
      otherAssets: { cents: 34500, estimated: false },
      debt: { cents: 150000, totalCents: 150000, currentInvoiceCents: 30000, installmentInvoices: 4, lastMonth: '2027-03' },
    },
    income: { receivedCents: 500000, expectedCents: 600000 },
    confirmed: { realizedCents: 0, count: 0, items: [] },
    moneyInAccountsCents: 1234500,
    cardDebt: CARD_DEBT,
    ...over,
  });
  const NET_WORTH = (over = {}) => ({
    currency: 'BRL',
    incomeBasis: 'realized',
    months: [
      { month: monthKey, cash: 12345, investments: 9000, reserves: 0, fgts: 345, cardDebt: -1500, total: 20190, savings: { income: 5000, expense: 2500, surplus: 2500, contributed: 0, rate: 50 } },
    ],
    composition: [{ kind: 'cash', id: 'acc-1', name: 'Conta Alfa', amount: 12345, estimated: false, valuationDate: null }],
    moneyInAccountsCents: 1234500,
    cardDebt: CARD_DEBT,
    ...over,
  });

  const serve = (routes) => {
    fake.people = async (method, url) => {
      const answer = routes[url];
      if (method === 'GET' && answer !== undefined) return { status: 200, body: { success: true, data: typeof answer === 'function' ? answer() : answer } };
      throw Object.assign(new Error('not found'), { status: 404 });
    };
  };

  function reset() {
    B.appQueryClient.clear();
    B.onlineManager.setOnline(true);
    globalThis.__currentUser = { uid: USER };
    globalThis.__defaultHousehold = HOUSE;
    globalThis.__accountsPayload = { accounts: JSON.parse(JSON.stringify(ACCOUNTS)), totals: [] };
    globalThis.__categoriesPayload = [];
    globalThis.__translations = undefined;
    w.localStorage.clear();
    fake.calls.length = 0;
  }
  const client = () => new B.QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });

  function Where() {
    const loc = B.useMoneyLocation();
    return B.createElement('output', { 'data-testid': 'where' }, loc.pathname);
  }
  async function mount(element, route = '/app') {
    document.body.innerHTML = '<div id="root"></div>';
    const root = B.createRoot(document.getElementById('root'));
    const routes = B.createElement(B.MoneyRoutes, null,
      B.createElement(B.MoneyRoute, { path: '/app/savings', element: B.createElement('p', null, 'ECONOMIAS-ABERTA') }),
      B.createElement(B.MoneyRoute, { path: '/app/goals', element: B.createElement('p', null, 'METAS-ABERTA') }),
      B.createElement(B.MoneyRoute, { path: '/app/net-worth', element: B.createElement('p', null, 'PATRIMONIO-ABERTO') }),
      B.createElement(B.MoneyRoute, { path: '*', element: element }));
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

  const homeRoutes = (over = {}) => ({
    '/dashboard/home': () => HOME(over.home),
    '/dashboard/overview': OVERVIEW,
    '/dashboard/cash-flow': FLOW,
    ...over.routes,
  });

  // ---- Início ----------------------------------------------------------------------------------------------------
  as('MS1 Início shows the total in the accounts the server sends, not the sum it makes itself', async () => {
    serve(homeRoutes());
    await mount(B.createElement(B.MobileHome));
    const total = byId('home-total-accounts');
    assert.ok(total, 'no total of the accounts on the Início');
    assert.match(total.textContent, /Total nas contas/);
    assert.match(total.textContent, /R\$ 12345\.00/, 'not the number of the server');
    assert.doesNotMatch(total.textContent, /R\$ 3000\.00/, 'shows its own sum');
  });

  as('MS2 Início on a backend that does not send the total yet falls back to the sum of the cash accounts', async () => {
    serve(homeRoutes({ home: { moneyInAccountsCents: undefined, cardDebt: undefined } }));
    await mount(B.createElement(B.MobileHome));
    const total = byId('home-total-accounts');
    assert.ok(total, 'no total on the old backend');
    assert.match(total.textContent, /R\$ 3000\.00/);
  });

  as('MS3 the first block is "Sobra do mês", never "Saldo previsto"', async () => {
    serve(homeRoutes());
    await mount(B.createElement(B.MobileHome));
    const block = byId('home-block-leftover');
    assert.match(block.querySelector('h2').textContent, /Sobra do mês/);
    assert.doesNotMatch(bodyText(), /Saldo previsto/i);
  });

  as('MS4 tapping "Sobra do mês" shows the math: income, expenses, what is still to come, and the leftover', async () => {
    serve(homeRoutes());
    await mount(B.createElement(B.MobileHome));
    assert.equal(byId('home-leftover-math'), null, 'the math is open before the tap');
    const toggle = byId('home-leftover-toggle');
    assert.ok(toggle, 'the leftover is not tappable');
    assert.equal(toggle.getAttribute('aria-expanded'), 'false');
    await click(toggle);
    const math = byId('home-leftover-math');
    assert.ok(math, 'tap shows no math');
    assert.equal(toggle.getAttribute('aria-expanded'), 'true');
    const text = math.textContent;
    assert.match(text, /Receitas do mês/);
    assert.match(text, /R\$ 4000\.00/);
    assert.match(text, /Despesas do mês/);
    assert.match(text, /R\$ -2500\.00/);
    assert.match(text, /Despesas que ainda vão vencer/);
    assert.match(text, /R\$ -500\.00/);
    assert.match(text, /Sobra do mês/);
    assert.match(text, /R\$ 1000\.00/, 'the leftover 4000 - 2500 - 500');
    await click(toggle);
    assert.equal(byId('home-leftover-math'), null, 'a second tap does not close it');
  });

  as('MS5 "Economias ›" on the Início opens Economias, not Metas', async () => {
    serve(homeRoutes());
    await mount(B.createElement(B.MobileHome));
    await click(byId('home-block-savings'));
    assert.equal(where(), '/app/savings');
    assert.match(bodyText(), /ECONOMIAS-ABERTA/);
  });

  // ---- Economias --------------------------------------------------------------------------------------------------
  as('MS6 Economias has a "Patrimônio" row that opens the Patrimônio', async () => {
    serve({ '/dashboard/savings': SAVINGS(), '/dashboard/home': HOME() });
    await mount(B.createElement(B.SavingsPage), '/app/savings-screen');
    const row = byId('savings-row-netWorth');
    assert.ok(row, 'no Patrimônio row');
    assert.match(row.textContent, /Patrimônio/);
    await click(row);
    assert.equal(where(), '/app/net-worth');
  });

  as('MS7 Economias tells the invoice of the month and the total debt', async () => {
    serve({ '/dashboard/savings': SAVINGS() });
    await mount(B.createElement(B.SavingsPage), '/app/savings-screen');
    const row = byId('savings-row-debt');
    assert.ok(row, 'no debt row');
    assert.ok(row.textContent.includes(DEBT_LINE), `debt row says: ${row.textContent}`);
    assert.match(row.textContent, /R\$ -1500\.00/);
  });

  as('MS8 Economias on an old backend (no cardDebt, no invoice) keeps the old debt row without breaking', async () => {
    serve({ '/dashboard/savings': SAVINGS({ cardDebt: undefined, moneyInAccountsCents: undefined, accumulated: { ...SAVINGS().accumulated, debt: { cents: 97490, installmentInvoices: 2, lastMonth: '2027-01' } } }) });
    await mount(B.createElement(B.SavingsPage), '/app/savings-screen');
    const row = byId('savings-row-debt');
    assert.match(row.textContent, /R\$ -974\.90/);
    assert.doesNotMatch(row.textContent, /Fatura de/);
  });

  // ---- Cartões ----------------------------------------------------------------------------------------------------
  const cardProps = (over = {}) => ({
    loading: false, invoiceError: false, onRetryInvoice() {},
    cards: [{ id: 'card-a', name: 'Cartão Alfa', type: 'CREDIT', isActive: true }, { id: 'card-b', name: 'Cartão Beta', type: 'CREDIT', isActive: true }],
    selectedAccount: { id: 'card-a', name: 'Cartão Alfa', type: 'CREDIT', isActive: true },
    onSelectCard() {}, limitsOf: () => null, effectiveClosing: null, statementView: null, invoiceLoading: false, invoiceTotal: 0, isPaid: false,
    paidWithName: null, monthName, purchases: [], purchasesCount: 0, hasMorePurchases: false, loadingMorePurchases: false,
    onLoadMorePurchases() {}, onPay() {}, onUndoPayment() {}, onEditTransaction() {}, onDeleteTransaction() {}, onMarkAsPaid() {}, onViewTransaction() {},
    onNewCard() {}, onEditCard() {}, onDeleteCard() {}, onNewPurchase() {}, onImport() {}, householdId: HOUSE, baseCurrency: 'BRL',
    ...over,
  });

  as('MS9 Cartões tells the debt of the card on screen and the total of the household', async () => {
    serve({});
    await mount(B.createElement(B.MobileCreditCards, cardProps({ cardDebt: CARD_DEBT })));
    const card = byId('cards-debt-card');
    assert.ok(card, 'no debt line for the card');
    assert.ok(card.textContent.includes(`Fatura de ${monthName} R$ 200.00 · dívida total R$ 1000.00`), `card line: ${card.textContent}`);
    const all = byId('cards-debt-total');
    assert.ok(all, 'no debt of the household');
    assert.ok(all.textContent.includes(DEBT_LINE), `household line: ${all.textContent}`);
  });

  as('MS10 Cartões without cardDebt (old backend) draws no debt block and still works', async () => {
    serve({});
    await mount(B.createElement(B.MobileCreditCards, cardProps({ cardDebt: null })));
    assert.equal(byId('cards-debt-card'), null);
    assert.equal(byId('cards-debt-total'), null);
    assert.match(bodyText(), /Cartão Alfa/);
  });

  // ---- Patrimônio -------------------------------------------------------------------------------------------------
  as('MS11 Patrimônio shows the same debt next to the monthly series', async () => {
    serve({ '/dashboard/net-worth': NET_WORTH() });
    await mount(B.createElement(B.NetWorthPage), '/app/net-worth-screen');
    const el = byId('nw-card-debt');
    assert.ok(el, 'no current debt on the Patrimônio');
    assert.ok(el.textContent.includes(DEBT_LINE), `patrimônio says: ${el.textContent}`);
    assert.ok(byId('nw-total'), 'the series screen is gone');
  });

  as('MS12 Patrimônio on an old backend shows no debt line and keeps the series', async () => {
    serve({ '/dashboard/net-worth': NET_WORTH({ cardDebt: undefined, moneyInAccountsCents: undefined }) });
    await mount(B.createElement(B.NetWorthPage), '/app/net-worth-screen');
    assert.equal(byId('nw-card-debt'), null);
    assert.ok(byId('nw-total'));
  });

  as('MS13 the three screens say the same debt', async () => {
    serve({ '/dashboard/savings': SAVINGS(), '/dashboard/net-worth': NET_WORTH() });
    const seen = [];
    await mount(B.createElement(B.SavingsPage), '/app/savings-screen');
    seen.push(byId('savings-row-debt').textContent);
    await unmount();
    await mount(B.createElement(B.NetWorthPage), '/app/net-worth-screen');
    seen.push(byId('nw-card-debt').textContent);
    await unmount();
    await mount(B.createElement(B.MobileCreditCards, cardProps({ cardDebt: CARD_DEBT })));
    seen.push(byId('cards-debt-total').textContent);
    for (const text of seen) assert.ok(text.includes(DEBT_LINE), `a screen disagrees: ${text}`);
  });
}
