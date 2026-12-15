// P36 L4: the REAL Início, Economias, Cartões (mobile) and Patrimônio under jsdom with a fake server. One definition of
// money on every screen: the total in the accounts on the Início, "Sobra do mês" with its math, "Economias ›" opening
// Economias, the Patrimônio row, and the same card debt ("fatura de <mês> R$ X · dívida total R$ Y") in the three
// screens. Registered by scenarios.mjs, names MS*. Every value is invented.
import assert from 'node:assert/strict';
import { countMoney, serveDemo } from './demo-guard.mjs';

const HOUSE = 'house-ms-1';
const USER = 'user-ms-1';
const MONTHS_PT = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

export function registerMoneyScreensScenarios({ B, w, fake, scenario, flush, bodyText, click, all }) {
  // The Patrimônio chart measures its box.
  globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };
  let current = null;
  const now = new Date();
  const two = (n) => String(n).padStart(2, '0');
  const today = `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
  const monthKey = today.slice(0, 7);
  const monthName = MONTHS_PT[now.getMonth()];
  const nextIndex = (now.getMonth() + 1) % 12;
  const nextMonthName = MONTHS_PT[nextIndex];
  const nextMonthKey = `${nextIndex === 0 ? now.getFullYear() + 1 : now.getFullYear()}-${two(nextIndex + 1)}`;

  // The household's card debt as the server's money definitions send it (cents): invoice 300.00 of a 1500.00 debt.
  const CARD_DEBT = {
    totalCents: 150000,
    currentInvoiceCents: 30000,
    currentInvoiceAmountCents: 40000,
    previousOpenCents: 0,
    installmentInvoices: 4,
    lastMonth: '2027-03',
    cards: [
      { accountId: 'card-a', name: 'Cartão Alfa', totalCents: 100000, currentInvoiceCents: 20000, currentInvoiceMonth: monthKey, dueDate: `${monthKey}-12`, state: 'closed' },
      { accountId: 'card-b', name: 'Cartão Beta', totalCents: 50000, currentInvoiceCents: 10000, currentInvoiceMonth: nextMonthKey, dueDate: `${nextMonthKey}-08`, state: 'open' },
    ],
  };
  // The contract before the review: the cards carry no invoice month.
  const OLD_DEBT = { ...CARD_DEBT, cards: CARD_DEBT.cards.map(({ accountId, name, totalCents, currentInvoiceCents }) => ({ accountId, name, totalCents, currentInvoiceCents })) };
  // What the page hands to the screen: the answer already read (readCardDebt adds the flag)
  const READ_DEBT = { ...CARD_DEBT, invoiceMonths: true };
  const DEBT_LINE = 'Faturas atuais R$ 300.00 · dívida total R$ 1500.00';
  const CARD_A_LINE = `Fatura de ${monthName} R$ 200.00, vence 12/${monthKey.slice(5)} · dívida total R$ 1000.00`;
  const CARD_B_LINE = `Fatura de ${nextMonthName} R$ 100.00, vence 08/${nextMonthKey.slice(5)} · dívida total R$ 500.00`;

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

  // ---- P47 #06: the Início with the leftover without sentences and "Nas contas" in one line -----------------------------
  as('P47-6a the sentences of the leftover are inside "Ver a conta", not on the front', async () => {
    serve(homeRoutes());
    await mount(B.createElement(B.MobileHome));
    const block = () => byId('home-block-leftover').textContent;
    assert.doesNotMatch(block(), /fica livre|Inclui /, 'a sentence of the leftover is on the front');
    await click(byId('home-leftover-toggle'));
    assert.match(block(), /fica livre|Inclui /, 'the sentences are not inside "Ver a conta"');
  });

  as('P47-6b "Nas contas" is one line; the amount of each account opens with a tap', async () => {
    serve(homeRoutes());
    await mount(B.createElement(B.MobileHome));
    assert.equal(byId('home-balance-row'), null, 'the accounts are on the front');
    await click(byId('home-total-accounts'));
    assert.ok(byId('home-balance-row'), 'the accounts do not open');
  });

  as('P47-6c a goal of the month that was hit shows a badge, and no "Acumulado"', async () => {
    serve(homeRoutes({ home: { savings: { savedCents: 50000, goalCents: 30000, accumulatedCents: 900000, estimated: false } } }));
    await mount(B.createElement(B.MobileHome));
    const block = byId('home-block-savings').textContent;
    assert.match(block, /meta batida/i);
    assert.doesNotMatch(block, /Acumulado/);
  });

  as('P47-6d a bill to pay is one line, without "Pendente"', async () => {
    serve(homeRoutes());
    await mount(B.createElement(B.MobileHome));
    await flush(20);
    const bills = byId('home-block-bills');
    assert.ok(bills, 'no bills block');
    assert.doesNotMatch(bills.textContent, /Pendente/);
  });

  for (const wide of [false, true]) {
    as(`P47-6h guard: the Início of the demo shows at most 9 values of money (${wide ? 'computer' : 'phone'})`, async () => {
      serveDemo(fake, B);
      globalThis.__defaultHousehold = 'demo-casa';
      await mount(B.createElement(B.MobileHome, wide ? { wide: true } : {}));
      await flush(40);
      assert.ok(byId('home-block-leftover'), 'the demo did not draw the Início');
      const count = countMoney(byId('mobile-home').textContent);
      assert.ok(count <= 9, `the Início shows ${count} values of money`);
    });
  }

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

  // P47 #07: one value, the total debt of today (the invoice of the month is on Cartões)
  as('MS7 Economias tells the total debt of today as one value', async () => {
    serve({ '/dashboard/savings': SAVINGS() });
    await mount(B.createElement(B.SavingsPage), '/app/savings-screen');
    const row = byId('savings-row-debt');
    assert.ok(row, 'no debt row');
    assert.match(row.textContent, /Hoje/, `debt row says: ${row.textContent}`);
    assert.equal((row.textContent.match(/R\$/g) ?? []).length, 1, `more than one value: ${row.textContent}`);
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
    await mount(B.createElement(B.MobileCreditCards, cardProps({ cardDebt: READ_DEBT })));
    const card = byId('cards-debt-card');
    assert.ok(card, 'no debt line for the card');
    assert.ok(card.textContent.includes(CARD_A_LINE), `card line: ${card.textContent}`);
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

  as('MS9b Cartões: the second card is on another month, and its line says its own invoice and due day', async () => {
    serve({});
    const cards = cardProps().cards;
    await mount(B.createElement(B.MobileCreditCards, cardProps({ cardDebt: READ_DEBT, selectedAccount: cards[1] })));
    const card = byId('cards-debt-card');
    assert.ok(card.textContent.includes(CARD_B_LINE), `card line: ${card.textContent}`);
    assert.ok(byId('cards-debt-total').textContent.includes(DEBT_LINE));
  });

  as('MS9c Cartões on the old contract (no invoice month on the cards) keeps the line it had, with the month of today', async () => {
    serve({});
    await mount(B.createElement(B.MobileCreditCards, cardProps({ cardDebt: { ...OLD_DEBT, invoiceMonths: false } })));
    assert.ok(byId('cards-debt-total').textContent.includes(`Fatura de ${monthName} R$ 300.00 · dívida total R$ 1500.00`));
    assert.ok(byId('cards-debt-card').textContent.includes(`Fatura de ${monthName} R$ 200.00 · dívida total R$ 1000.00`));
  });

  // ---- Economias in a past month ----
  as('MS14 Economias opened on a past month: the debt line is the debt of today, with no month of the screen', async () => {
    serve({ '/dashboard/savings': SAVINGS({ month: '2026-03' }) });
    await mount(B.createElement(B.SavingsPage), '/app/savings-screen');
    // P47 #07: one value (the debt of today), no month of the screen and no invoice repeated
    const row = byId('savings-row-debt').textContent;
    assert.match(row, /Hoje/, row);
    assert.ok(row.includes('1500.00'), row);
    assert.doesNotMatch(row, /março|Faturas atuais|Fatura de/i);
    serve({ '/dashboard/savings': SAVINGS({ month: '2026-03', cardDebt: OLD_DEBT }) });
    await unmount();
    await mount(B.createElement(B.SavingsPage), '/app/savings-screen');
    const old = byId('savings-row-debt').textContent;
    assert.ok(old.includes('1500.00'), old);
    assert.doesNotMatch(old, /março|Fatura de/i);
  });

  as('MS14b Economias tells which goals are kept in an investment', async () => {
    const base = SAVINGS();
    serve({ '/dashboard/savings': SAVINGS({ accumulated: { ...base.accumulated, goals: { cents: 0, count: 1, inInvestmentsCount: 2 } } }) });
    await mount(B.createElement(B.SavingsPage), '/app/savings-screen');
    const row = byId('savings-row-goals').textContent;
    assert.match(row, /1 meta/);
    assert.match(row, /2 metas estão em Investimentos/);
  });

  // ---- Extrato da conta ----
  const row = (over) => ({ transaction: { id: 't1', description: 'Pix para a reserva', amount: 100, type: 'TRANSFER', date: new Date(2026, 11, 3), paid: true, accountId: 'acc-1', ...over },
    accounts: ACCOUNTS, baseCurrency: 'BRL', onEdit() {}, onDelete() {}, onMarkAsPaid: async () => {}, onView() {}, formatTransactionDescription: (t) => t.description,
    getCategoryIcon: () => () => null, t: {} });
  const amountOf = () => document.querySelector('li [data-testid="row-amount"]');

  as('MS15 a transfer row of the statement of an account shows its sign and colour: out is red with -, in is green with +', async () => {
    serve({});
    await mount(B.createElement(B.TransactionItem, row({ accountAmount: -100 })));
    assert.match(amountOf().textContent, /^-R\$ 100\.00$/);
    assert.match(amountOf().className, /text-red-500/);
    await unmount();
    await mount(B.createElement(B.TransactionItem, row({ accountAmount: 25 })));
    assert.match(amountOf().textContent, /^\+R\$ 25\.00$/);
    assert.match(amountOf().className, /text-green-500/);
  });

  as('MS16 a transfer row without accountAmount (any other list) stays neutral, as before', async () => {
    serve({});
    await mount(B.createElement(B.TransactionItem, row({})));
    assert.match(amountOf().textContent, /^R\$ 100\.00$/);
    assert.match(amountOf().className, /text-blue-500/);
  });

  // ---- Formulário de conta: "Saldo desde" ----
  const mountAccountForm = async (account, defaultType) => {
    document.body.innerHTML = '<div id="root"></div>';
    globalThis.__household = { id: HOUSE, name: 'Pessoal' };
    const root = B.createRoot(document.getElementById('root'));
    await B.act(async () => {
      root.render(B.createElement(B.QueryClientProvider, { client: client() },
        B.createElement(B.TransactionsProvider, null, B.createElement(B.AccountModal, { account, onClose() {}, defaultType }))));
    });
    current = { root };
    await flush(60);
  };
  const submitForm = async () => {
    await B.act(async () => { document.querySelector('form').dispatchEvent(new w.Event('submit', { bubbles: true, cancelable: true })); });
    await flush(80);
  };
  const type = async (input, value) => {
    const setter = Object.getOwnPropertyDescriptor(w.HTMLInputElement.prototype, 'value').set;
    await B.act(async () => { setter.call(input, value); input.dispatchEvent(new w.Event('input', { bubbles: true })); });
  };
  const sinceButton = () => document.querySelector('[data-testid="account-opening-since"] button');

  as('MS17 creating an account: "Saldo desde" explains itself, the day picked goes to the API as openingBalanceDate', async () => {
    serve({});
    await mountAccountForm(null, 'CHECKING');
    const field = byId('account-opening-since');
    assert.ok(field, 'no "Saldo desde" field');
    assert.match(field.textContent, /Saldo desde/);
    assert.match(field.textContent, /se este dinheiro já existia antes, informe desde quando, para o Patrimônio dos meses anteriores/i);
    await type(document.querySelector('input[type="text"]'), 'Conta Alfa');
    await click(sinceButton());
    const day5 = [...document.querySelectorAll('button')].find((b) => (b.textContent ?? '').trim() === '5');
    assert.ok(day5, 'no day 5 in the calendar');
    await click(day5);
    await submitForm();
    const call = fake.calls.find((c) => c.kind === 'create-account');
    assert.ok(call, 'the account was not created');
    assert.equal(call.payload.openingBalanceDate, `${monthKey}-05`);
  });

  as('MS17b creating without picking a day sends no openingBalanceDate', async () => {
    serve({});
    await mountAccountForm(null, 'CHECKING');
    await type(document.querySelector('input[type="text"]'), 'Conta Beta');
    await submitForm();
    const call = fake.calls.find((c) => c.kind === 'create-account');
    assert.ok(call, 'the account was not created');
    assert.equal('openingBalanceDate' in call.payload, false);
  });

  as('MS18 a card has no "Saldo desde"', async () => {
    serve({});
    await mountAccountForm(null, 'CREDIT');
    assert.equal(byId('account-opening-since'), null);
  });

  as('MS19 editing an account shows its "Saldo desde" (the ISO of the server cut to the day) and an untouched form does not send it', async () => {
    serve({});
    const account = { id: 'acc-1', name: 'Conta Alfa', type: 'CHECKING', balance: 1000, color: '#3b82f6', openingBalanceDate: '2026-11-05T00:00:00.000Z' };
    await mountAccountForm(account, 'CHECKING');
    assert.match(byId('account-opening-since').textContent, /05\/11\/2026/);
    await submitForm();
    const call = fake.calls.find((c) => c.kind === 'update-account');
    assert.ok(call, 'the account was not updated');
    assert.equal('openingBalanceDate' in call.payload, false);
  });

  // ---- Patrimônio -------------------------------------------------------------------------------------------------
  as('MS11 Patrimônio shows the same debt next to the monthly series', async () => {
    serve({ '/dashboard/net-worth': NET_WORTH() });
    await mount(B.createElement(B.NetWorthPage), '/app/net-worth-screen');
    const el = byId('nw-card-debt');
    assert.ok(el, 'no current debt on the Patrimônio');
    assert.ok(el.textContent.includes(DEBT_LINE), `patrimônio says: ${el.textContent}`);
    assert.match(el.textContent, /Dívida total dos cartões \(com parcelas futuras\)/);
    const note = byId('nw-debt-note');
    assert.ok(note, 'no note on why the Patrimônio total is smaller');
    assert.match(note.textContent, /só o que já venceu ou está na fatura/);
    assert.ok(byId('nw-total'), 'the series screen is gone');
  });

  as('MS12 Patrimônio on an old backend shows no debt line and keeps the series', async () => {
    serve({ '/dashboard/net-worth': NET_WORTH({ cardDebt: undefined, moneyInAccountsCents: undefined }) });
    await mount(B.createElement(B.NetWorthPage), '/app/net-worth-screen');
    assert.equal(byId('nw-card-debt'), null);
    assert.equal(byId('nw-debt-note'), null);
    assert.ok(byId('nw-total'));
  });

  // ---- P47 #16: Patrimônio and Renda without fixed notes -----------------------------------------------------------
  const HISTORY = /Os meses anteriores são reconstruídos/;
  as('P47-16a Patrimônio: formula, history and basis of the savings are in the "i"; the savings show the rate and open the rest; no "Avaliação" without an account', async () => {
    serve({ '/dashboard/net-worth': NET_WORTH() });
    await mount(B.createElement(B.NetWorthPage), '/app/net-worth-screen');
    const text = () => document.body.textContent;
    for (const fixed of [/Contas \+ investimentos \+ FGTS/, /sobre a renda realizada/, HISTORY]) assert.doesNotMatch(text(), fixed, `fixed note on the screen: ${fixed}`);
    assert.doesNotMatch(text(), /Valor de mercado do investimento|Cadastre uma conta do tipo Investimento/, 'the block "Avaliação" shows with no account to value');
    assert.ok(document.querySelector('[data-testid="nw-rate"]'), 'no rate');
    // guard of values: total, debt, the group and its line (9 before, with income, expense, surplus and contributed on the front)
    assert.ok(countMoney(bodyText()) <= 5, `Patrimônio shows ${countMoney(bodyText())} values of money (goal: at most 5)`);
    assert.doesNotMatch(text(), /Renda realizada|Sobra/, 'the savings breakdown is on the front');
    await click(document.querySelector('[data-testid="nw-savings-toggle"]'));
    assert.match(text(), /Sobra/);
    await click(document.querySelector('[data-testid="page-header-info"]'));
    assert.ok(document.querySelector('[data-testid="page-header-info-text"]').textContent.length > 60, 'the notes are not in the "i"');
  });

  as('P47-16b Renda with one job: the month and the job show one number each; salary, benefits and extras open with a tap; the hint is in the "i"', async () => {
    const world = { today, month: monthKey, transactions: [], accounts: [] };
    serve({
      '/payroll/employments': () => B.demoEmployments(world),
      '/payroll/events': () => B.demoPayrollEvents(world, undefined, undefined),
      '/people': () => B.demoPeople(),
    });
    await mount(B.createElement(B.IncomePage), '/app/income-screen');
    const text = () => document.body.textContent;
    assert.ok(text().includes('Empresa de exemplo'), `the job is not on the screen: ${text().slice(0, 300)}`);
    assert.doesNotMatch(text(), /Benefícios|Extras/, 'the breakdown is on the front');
    // guard of values: the month, the job and one per upcoming event (13 before, with salary and benefits twice)
    assert.ok(countMoney(bodyText()) <= 9, `Renda shows ${countMoney(bodyText())} values of money (goal: at most 9)`);
    const toggle = document.querySelector('[data-testid="income-month-toggle"]');
    assert.ok(toggle, 'the total of the month does not open');
    await click(toggle);
    assert.match(text(), /Benefícios/);
  });

  as('MS13 the three screens say the same debt', async () => {
    serve({ '/dashboard/savings': SAVINGS(), '/dashboard/net-worth': NET_WORTH() });
    const seen = [];
    await mount(B.createElement(B.SavingsPage), '/app/savings-screen');
    // P47 #07: Economias shows the debt as one value; it is the same total the other screens tell
    const savingsRow = byId('savings-row-debt').textContent;
    assert.ok(savingsRow.includes('1500.00'), `Economias disagrees: ${savingsRow}`);
    await unmount();
    await mount(B.createElement(B.NetWorthPage), '/app/net-worth-screen');
    seen.push(byId('nw-card-debt').textContent);
    await unmount();
    await mount(B.createElement(B.MobileCreditCards, cardProps({ cardDebt: READ_DEBT })));
    seen.push(byId('cards-debt-total').textContent);
    for (const text of seen) assert.ok(text.includes(DEBT_LINE), `a screen disagrees: ${text}`);
  });

  // ---- P47 #03: the invoice value once, the chart "Faturas" with the invoices before -------------------------------
  const ym = (offset) => { const d = new Date(now.getFullYear(), now.getMonth() + offset, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };
  const commitMonth = (offset, total) => ({ month: ym(offset), closingDate: `${ym(offset)}-25`, dueDate: `${ym(offset + 1)}-05`, state: 'open',
    posted: total, postedInstallments: total, postedRecurrences: 0, postedPurchases: 0, forecast: 0, expectedTotal: total, expectedIncome: 0, incomeShare: null });
  const COMMIT = {
    accountId: 'card-a',
    months: [commitMonth(0, 653.1), commitMonth(1, 172), commitMonth(2, 172), commitMonth(3, 172), commitMonth(4, 172), commitMonth(5, 172)],
    totals: { posted: 0, postedInstallments: 0, postedRecurrences: 0, postedPurchases: 0, forecast: 0, expectedTotal: 0, expectedIncome: 0, incomeShare: null },
    past: [
      { month: ym(-2), closingDate: `${ym(-2)}-25`, dueDate: `${ym(-1)}-05`, state: 'paid', total: 812, past: true },
      { month: ym(-1), closingDate: `${ym(-1)}-25`, dueDate: `${ym(0)}-05`, state: 'paid', total: 958, past: true },
    ],
  };
  const commitRoute = `/transactions/credit-cards/card-a/commitment`;
  const openView = (over = {}) => ({ state: 'open', statementTotal: 653.1, outstanding: 0, payments: 0, debtTotal: 653.1, closingLabel: '25/12', dueLabel: '05/01',
    forecast: { applicable: true, items: [], total: 0, posted: 653.1, expectedClosingTotal: 653.1 }, ...over });
  const oneCard = { cards: [{ id: 'card-a', name: 'Cartão Alfa', type: 'CREDIT', isActive: true }] };
  const occurrences = (needle) => bodyText().split(needle).length - 1;

  as('P47-3a with posted = expected = debt, the invoice value shows once', async () => {
    serve({ [commitRoute]: { ...COMMIT, past: undefined, months: COMMIT.months.slice(0, 1) } });
    await mount(B.createElement(B.MobileCreditCards, cardProps({ ...oneCard, statementView: openView(), invoiceTotal: 653.1, purchasesCount: 6 })));
    await flush(20);
    assert.equal(occurrences('653.10'), 1, `the invoice value shows ${occurrences('653.10')} times`);
  });

  as('P47-3b a forecast above what is posted adds one line "+ R$ X previstos"; a debt with future installments adds "Dívida total"', async () => {
    serve({ [commitRoute]: { ...COMMIT, past: undefined } });
    await mount(B.createElement(B.MobileCreditCards, cardProps({ ...oneCard, invoiceTotal: 653.1,
      statementView: openView({ debtTotal: 1513.1, forecast: { applicable: true, items: [], total: 120, posted: 653.1, expectedClosingTotal: 773.1 } }) })));
    await flush(20);
    assert.match(bodyText(), /\+ R\$ 120\.00 previstos/);
    assert.match(bodyText(), /Dívida total R\$ 1513\.10/);
  });

  as('P47-3g a closed invoice also shows its value once, with "Dívida total" as a line only when it differs', async () => {
    serve({ [commitRoute]: { ...COMMIT, past: undefined, months: COMMIT.months.slice(0, 1) } });
    await mount(B.createElement(B.MobileCreditCards, cardProps({ ...oneCard, invoiceTotal: 653.1, statementView: openView({ state: 'closed', debtTotal: 900 }) })));
    await flush(20);
    assert.equal(occurrences('653.10'), 1, 'the value of the closed invoice shows once');
    assert.match(bodyText(), /Dívida total R\$ 900\.00/);
  });

  as('P47-3c "Dívida dos cartões" only with two cards or more', async () => {
    serve({});
    await mount(B.createElement(B.MobileCreditCards, cardProps({ ...oneCard, cardDebt: READ_DEBT })));
    assert.equal(byId('cards-debt'), null, 'the household debt with one card');
  });

  as('P47-3d the chart "Faturas" asks for 2 invoices before and shows them apart from the current and the next ones, with a comparison', async () => {
    serve({ [commitRoute]: COMMIT });
    await mount(B.createElement(B.MobileCreditCards, cardProps({ ...oneCard, statementView: openView(), invoiceTotal: 653.1 })));
    await flush(30);
    const asked = fake.calls.filter((c) => c.url === commitRoute).map((c) => c.payload?.past);
    assert.ok(asked.includes(2), `the screen did not ask past=2 (asked ${JSON.stringify(asked)})`);
    assert.equal(all('[data-kind="past"]').length, 2, 'two past columns');
    assert.equal(all('[data-kind="current"]').length, 1, 'one current column');
    assert.ok(all('[data-kind="next"]').length >= 1, 'next columns');
    assert.match(bodyText(), /32% abaixo de/);
  });

  as('P47-3e an older server (no invoices before) draws the chart without past columns and without the comparison', async () => {
    serve({ [commitRoute]: { ...COMMIT, past: undefined } });
    await mount(B.createElement(B.MobileCreditCards, cardProps({ ...oneCard, statementView: openView(), invoiceTotal: 653.1 })));
    await flush(30);
    assert.equal(all('[data-kind="past"]').length, 0);
    assert.doesNotMatch(bodyText(), /abaixo de|acima de/);
  });

  as('P47-3f guard: the invoice of the demo card shows its value once on Cartões, and the chart draws the invoices before', async () => {
    serveDemo(fake, B);
    const demoCard = { id: 'demo-cartao', name: 'Cartão de crédito', type: 'CREDIT', isActive: true };
    await mount(B.createElement(B.MobileCreditCards, cardProps({ cards: [demoCard], selectedAccount: demoCard, householdId: 'demo-casa', statementView: openView(), invoiceTotal: 653.1 })));
    await flush(40);
    assert.equal(occurrences('653.10'), 1, `the value of the invoice shows ${occurrences('653.10')} times`);
    assert.ok(all('[data-kind="past"]').length >= 1, 'the demo answered no invoice before');
    assert.ok(countMoney(bodyText()) <= 4, `Cartões shows ${countMoney(bodyText())} values of money`);
  });
}
