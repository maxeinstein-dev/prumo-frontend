// P33 L4: the REAL add sheet (mobile) and the REAL full lançamento form under jsdom.
// (1) The account the sheet suggests: the last one used for that type; an income never suggests a card; the pills keep their order.
// (2) The footer with the main button stays out of the scroll area of the sheet. (3) A failed validation scrolls to the first error.
// (4) Closing with typed data asks first. Invented data only. Layout itself (375 px) is checked in the browser, not here.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { lendDom } from './dom-lend.mjs';

export function registerEntryFormScenarios({ B, w, fake, scenario, flush, all, btn, click }) {
  if (!B.AddTransactionSheet || !B.TransactionModal) return;
  const ptBR = JSON.parse(fs.readFileSync(new URL('../../src/i18n/pt-BR.json', import.meta.url), 'utf8'));
  const ACCOUNTS = [
    { id: 'acc-main', householdId: 'h1', name: 'Conta Principal', type: 'CHECKING', isActive: true, availableBalance: 5000, totalBalance: 5000 },
    { id: 'acc-card', householdId: 'h1', name: 'Cartao Teste', type: 'CREDIT', isActive: true, availableBalance: 1000, totalBalance: 1000 },
    { id: 'acc-cash', householdId: 'h1', name: 'Carteira', type: 'CASH', isActive: true, availableBalance: 200, totalBalance: 200 },
  ];

  let current = null;
  let restoreDom = null;
  const scrolled = [];
  let originalScroll;
  let originalMatchMedia;

  async function mountTree(buildElement, { recent = {}, householdLate = false } = {}) {
    document.body.innerHTML = '<div id="root"></div>';
    w.localStorage.clear();
    for (const [key, value] of Object.entries(recent)) w.localStorage.setItem(`prumo.addSheet.recent.h1.${key}`, JSON.stringify(value));
    restoreDom = lendDom(w);
    originalScroll = w.Element.prototype.scrollIntoView;
    // A phone width (375 px): useBackLayer only arms a layer below 768 px.
    originalMatchMedia = w.matchMedia;
    w.matchMedia = (query) => ({
      matches: query.includes('max-width: 767px'), media: query, onchange: null,
      addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {}, dispatchEvent: () => false,
    });
    scrolled.length = 0;
    w.Element.prototype.scrollIntoView = function scrollIntoViewSpy() { scrolled.push(this); };
    globalThis.__translations = ptBR;
    globalThis.__accountsPayload = { accounts: ACCOUNTS, totals: [] };
    globalThis.__toasts = [];
    globalThis.__currentUser = { uid: 'u1' };
    globalThis.__defaultHousehold = householdLate ? undefined : 'h1'; // householdLate: the household arrives after the sheet opened
    globalThis.__household = { id: 'h1', name: 'Pessoal' };
    globalThis.__categoriesPayload = [];
    fake.calls = [];
    fake.people = async () => ({ status: 200, body: { success: true, data: [] } });
    const qc = new B.QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false } } });
    const root = B.createRoot(document.getElementById('root'));
    const render = () => root.render(B.createElement(B.QueryClientProvider, { client: qc }, B.createElement(B.TransactionsProvider, null, buildElement())));
    await B.act(async () => { render(); });
    await flush(40);
    current = { root, render };
  }
  async function unmount() {
    if (!current) return;
    const { root } = current;
    current = null;
    await B.act(async () => { root.unmount(); });
    await flush(30); // the history pops of the closed layers land now, not in the next scenario
    document.body.innerHTML = '';
    delete globalThis.__translations;
    w.Element.prototype.scrollIntoView = originalScroll;
    w.matchMedia = originalMatchMedia;
    restoreDom?.();
    restoreDom = null;
  }
  const as = (name, fn) => scenario(name, async () => { try { await fn(); } finally { await unmount(); } });

  // ---- the add sheet ----
  const counts = { closed: 0, fullForm: 0 };
  const mountSheet = (options) => {
    counts.closed = 0;
    counts.fullForm = 0;
    return mountTree(() => B.createElement(B.AddTransactionSheet, {
      // With `unmountOnClose` the screen takes the sheet away when it closes, as the real shell does.
      onClose: () => { counts.closed += 1; if (options?.unmountOnClose) queueMicrotask(() => current?.root.render(null)); },
      onOpenFullForm: () => { counts.fullForm += 1; },
    }), options);
  };
  const pill = (re) => all('button').find((b) => re.test((b.textContent ?? '').trim()));
  const groupPills = (label) => [...(document.querySelector(`[role="group"][aria-label="${label}"]`)?.querySelectorAll('button') ?? [])];
  const pressedIn = (label) => groupPills(label).filter((b) => b.getAttribute('aria-pressed') === 'true').map((b) => (b.textContent ?? '').trim());
  const typeInto = async (el, value) => {
    const setter = Object.getOwnPropertyDescriptor(w.HTMLInputElement.prototype, 'value').set;
    await B.act(async () => {
      setter.call(el, value);
      el.dispatchEvent(new w.Event('input', { bubbles: true }));
    });
    await flush(5);
  };
  const CARD = /Cartão de Crédito - Cartao Teste/;

  as('P33-E1 expense: the account suggested is the last one used for expenses, even a card (decision 1)', async () => {
    await mountSheet({ recent: { 'EXPENSE.account': ['acc-card'] } });
    assert.equal(pressedIn('Pago com').length, 1);
    assert.match(pressedIn('Pago com')[0], CARD);
  });

  as('P33-E2 income after a card purchase: "Recebido em" does not suggest the card', async () => {
    await mountSheet({ recent: { 'EXPENSE.account': ['acc-card'] } });
    await click(pill(/^Receita$/));
    const pressed = pressedIn('Recebido em');
    assert.equal(pressed.length, 1, 'one account is suggested');
    assert.doesNotMatch(pressed[0], CARD, 'an income never suggests a card');
  });

  as('P33-E3 income: the suggestion is the last account used for incomes', async () => {
    await mountSheet({ recent: { 'EXPENSE.account': ['acc-card'], 'INCOME.account': ['acc-cash', 'acc-main'] } });
    await click(pill(/^Receita$/));
    assert.deepEqual(pressedIn('Recebido em'), ['Dinheiro - Carteira']);
  });

  as('P33-E4 income whose history only holds a card still suggests another account', async () => {
    await mountSheet({ recent: { 'INCOME.account': ['acc-card'] } });
    await click(pill(/^Receita$/));
    assert.deepEqual(pressedIn('Recebido em'), ['Conta Principal']);
  });

  as('P33-E5 back to expense: the last account used for expenses comes back', async () => {
    await mountSheet({ recent: { 'EXPENSE.account': ['acc-card'], 'INCOME.account': ['acc-cash'] } });
    await click(pill(/^Receita$/));
    await click(pill(/^Despesa$/));
    assert.match(pressedIn('Pago com')[0], CARD);
  });

  as('P33-E6 the order of the account pills does not follow the use (list order, history only picks the suggestion)', async () => {
    await mountSheet({ recent: { 'EXPENSE.account': ['acc-cash', 'acc-card'] } });
    const labels = groupPills('Pago com').map((b) => (b.textContent ?? '').trim());
    assert.deepEqual(labels, ['Conta Principal', 'Cartão de Crédito - Cartao Teste', 'Dinheiro - Carteira']);
    assert.deepEqual(pressedIn('Pago com'), ['Dinheiro - Carteira'], 'the suggestion is still the last one used');
  });

  const refundBox = () => document.querySelector('#refund-toggle');
  const tick = async () => { await B.act(async () => { refundBox().click(); }); await flush(10); };

  as('P33-E22 income marked "É estorno" suggests the last expense account, a card included; unmarked, it does not', async () => {
    await mountSheet({ recent: { 'EXPENSE.account': ['acc-card'], 'INCOME.account': ['acc-main'] } });
    await click(pill(/^Receita$/));
    assert.deepEqual(pressedIn('Recebido em'), ['Conta Principal']);
    await tick();
    assert.match(pressedIn('Recebido em')[0], CARD, 'a refund on a card is the common case');
    await tick();
    assert.deepEqual(pressedIn('Recebido em'), ['Conta Principal'], 'unmarked: back to the income suggestion, never the card');
  });

  as('P33-E23 an account picked by hand stays when "É estorno" is marked and unmarked', async () => {
    await mountSheet({ recent: { 'EXPENSE.account': ['acc-card'] } });
    await click(pill(/^Receita$/));
    await click(pill(/^Dinheiro - Carteira$/));
    await tick();
    assert.deepEqual(pressedIn('Recebido em'), ['Dinheiro - Carteira']);
    await tick();
    assert.deepEqual(pressedIn('Recebido em'), ['Dinheiro - Carteira']);
  });

  as('P33-E7 an account the user picked by hand is kept when the type changes to one that accepts it', async () => {
    await mountSheet({ recent: { 'EXPENSE.account': ['acc-card'], 'INCOME.account': ['acc-main'] } });
    await click(pill(/^Dinheiro - Carteira$/));
    await click(pill(/^Receita$/));
    assert.deepEqual(pressedIn('Recebido em'), ['Dinheiro - Carteira']);
  });

  // ---- the footer ----
  const insideScroller = (el) => {
    for (let node = el.parentElement; node; node = node.parentElement) {
      if (/overflow-y-(auto|scroll)/.test(node.className?.toString() ?? '')) return node;
    }
    return null;
  };

  as('P33-E8 the "Lançar" button sits in a footer outside the scrolling body, in Despesa', async () => {
    await mountSheet();
    const launch = btn(/^Lançar$/);
    assert.ok(launch, 'the main button is drawn');
    assert.ok(!insideScroller(launch), 'the button is not inside the scrolled area');
  });

  as('P33-E9 the "Lançar" button stays in the footer in Receita and with "Outra data" open', async () => {
    await mountSheet();
    await click(pill(/^Receita$/));
    await click(pill(/^Outra data$/));
    assert.ok(!insideScroller(btn(/^Lançar$/)), 'the button is not inside the scrolled area');
    assert.ok(document.querySelector('[role="dialog"] [data-sheet-body]'), 'the body that scrolls is its own block');
  });

  // ---- confirm before closing ----
  const confirmShown = () => /Descartar/.test(document.body.textContent ?? '') && !!btn(/^Continuar editando$/);

  as('P33-E10 closing an empty sheet closes at once', async () => {
    await mountSheet();
    await click(btn(/^Fechar$/));
    assert.equal(counts.closed, 1);
    assert.equal(confirmShown(), false);
  });

  as('P33-E11 closing a sheet with a typed amount asks first; "Continuar editando" keeps it; "Descartar" closes', async () => {
    await mountSheet();
    await typeInto(document.querySelector('input[aria-label="Valor"]'), '1234');
    await click(btn(/^Fechar$/));
    assert.equal(counts.closed, 0, 'not closed yet');
    assert.ok(confirmShown(), 'the question is on screen');
    await click(btn(/^Continuar editando$/));
    assert.equal(counts.closed, 0);
    assert.equal(confirmShown(), false);
    assert.equal(document.querySelector('input[aria-label="Valor"]').value, '12,34', 'what was typed is still there');
    await click(btn(/^Fechar$/));
    await click(btn(/^Descartar$/));
    assert.equal(counts.closed, 1);
  });

  as('P33-E12 a typed description or a chosen category also counts as data', async () => {
    await mountSheet();
    await typeInto(document.querySelector('input[aria-label="Descrição"]'), 'Almoço inventado');
    await click(btn(/^Fechar$/));
    assert.ok(confirmShown());
  });

  as('P33-E13 Esc and a tap on the backdrop ask too', async () => {
    await mountSheet();
    await typeInto(document.querySelector('input[aria-label="Valor"]'), '500');
    await B.act(async () => { w.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); });
    await flush(5);
    assert.equal(counts.closed, 0);
    assert.ok(confirmShown());
    await click(btn(/^Continuar editando$/));
    await click(document.querySelector('.bg-black\\/50'));
    assert.equal(counts.closed, 0);
    assert.ok(confirmShown());
  });

  // ---- the Android back button (popstate) at 375 px ----
  const layerInHistory = () => w.history.state?.prumoLayer ?? null;
  /** The back button: the history goes back one entry and the window gets its popstate. */
  const pressBack = async () => {
    await B.act(async () => { w.history.back(); });
    await flush(30);
  };

  as('P33-B1 back with typed data asks; back again or "Continuar editando" keeps the sheet armed: the next back asks again', async () => {
    await mountSheet();
    await typeInto(document.querySelector('input[aria-label="Valor"]'), '1234');
    await pressBack();
    assert.ok(confirmShown(), 'first back: the question');
    assert.equal(counts.closed, 0);
    await pressBack();
    assert.equal(confirmShown(), false, 'back on the question is "continuar editando"');
    assert.equal(counts.closed, 0);
    await pressBack();
    assert.ok(confirmShown(), 'second back: the question again, the sheet did not close and the app did not leave');
    assert.equal(counts.closed, 0);
    await click(btn(/^Continuar editando$/));
    await pressBack();
    assert.ok(confirmShown(), 'third back, after the button: the question again');
    assert.equal(counts.closed, 0);
    assert.equal(document.querySelector('input[aria-label="Valor"]').value, '12,34', 'what was typed is still there');
  });

  as('P33-B2 X then "Descartar" leaves no stale entry of the sheet in the history', async () => {
    await mountSheet({ unmountOnClose: true });
    await typeInto(document.querySelector('input[aria-label="Valor"]'), '1234');
    assert.ok(layerInHistory(), 'the open sheet owns an entry');
    await click(btn(/^Fechar$/));
    await click(btn(/^Descartar$/));
    await flush(30);
    assert.equal(counts.closed, 1);
    assert.equal(layerInHistory(), null, 'no entry of the sheet is left behind');
  });

  as('P33-B3 an empty sheet closes with the back button, and leaves no entry', async () => {
    await mountSheet({ unmountOnClose: true });
    await pressBack();
    assert.equal(counts.closed, 1);
    assert.equal(layerInHistory(), null);
  });

  as('P33-D1 the household arrives after the sheet opened: the suggested account is read again with its history', async () => {
    await mountSheet({ recent: { 'EXPENSE.account': ['acc-cash'] }, householdLate: true });
    globalThis.__defaultHousehold = 'h1';
    await B.act(async () => { current.render(); });
    await flush(30);
    assert.deepEqual(pressedIn('Pago com'), ['Dinheiro - Carteira'], 'the last account used wins once the household is known');
  });

  // ---- the full form ----
  const closes = { n: 0 };
  const mountModal = (props = {}, options) => {
    closes.n = 0;
    return mountTree(() => B.createElement(B.TransactionModal, { transaction: null, onClose: () => { closes.n += 1; }, defaultAccountId: 'acc-main', ...props }), options);
  };
  const submitCreate = async () => { await B.act(async () => { btn(/^Criar$/).click(); }); await flush(60); };

  as('P33-E14 a failed validation scrolls to the first error ("Categoria é obrigatória")', async () => {
    await mountModal({ prefill: { type: 'EXPENSE', amount: 50, description: 'Conta inventada', category: '', accountId: 'acc-main' } });
    await submitCreate();
    assert.match(document.body.textContent ?? '', /Categoria é obrigatória/, 'the error is shown');
    assert.ok(scrolled.length > 0, 'the form scrolled');
    assert.match(scrolled[0].textContent ?? '', /Categoria é obrigatória/, 'it scrolled to the error message');
  });

  as('P33-E14b the insufficient-balance warning above the first error is not what the form scrolls to', async () => {
    await mountModal({ prefill: { type: 'EXPENSE', amount: 6000, description: 'x'.repeat(501), category: 'GROCERIES', accountId: 'acc-main', paid: true } });
    await submitCreate();
    const text = document.body.textContent ?? '';
    assert.match(text, /insuficiente|Saldo/i, 'the balance warning is drawn');
    assert.ok(scrolled.length > 0, 'the form scrolled');
    assert.doesNotMatch(scrolled[0].textContent ?? '', /insuficiente|Saldo/i, 'not to the balance warning');
    assert.ok(scrolled[0].hasAttribute('data-field-error'), 'it is a marked validation error');
  });

  as('P33-E15 a valid form does not scroll', async () => {
    await mountModal({ prefill: { type: 'EXPENSE', amount: 50, description: 'Conta inventada', category: 'GROCERIES', accountId: 'acc-main' } });
    await submitCreate();
    assert.equal(scrolled.length, 0);
  });

  as('P33-E16 the full form with nothing typed closes at once', async () => {
    await mountModal();
    await click(btn(/^Cancelar$/));
    assert.equal(closes.n, 1);
  });

  as('P33-E17 the full form with a typed description asks before closing', async () => {
    await mountModal();
    await typeInto(document.querySelector('input[name="description"]'), 'Anotei algo');
    await click(btn(/^Cancelar$/));
    assert.equal(closes.n, 0);
    assert.ok(confirmShown());
    await click(btn(/^Descartar$/));
    assert.equal(closes.n, 1);
  });

  as('P33-E18 the full form opened from the sheet with the sheet values asks before closing', async () => {
    await mountModal({ prefill: { type: 'EXPENSE', amount: 50, description: 'Conta inventada', category: 'GROCERIES', accountId: 'acc-main' } });
    await click(btn(/^Cancelar$/));
    assert.equal(closes.n, 0);
    assert.ok(confirmShown());
  });

  as('P33-E19 a saved lançamento closes without asking', async () => {
    await mountModal({ prefill: { type: 'EXPENSE', amount: 50, description: 'Conta inventada', category: 'GROCERIES', accountId: 'acc-main' } });
    await submitCreate();
    assert.equal(closes.n, 1);
    assert.equal(confirmShown(), false);
  });

  // ---- "Nova recorrência" ----
  const mountRecurring = () => mountTree(() => B.createElement(B.RecurringTransactionsPage));
  const openNewRecurring = async () => { await click(btn(/^Nova Transação Recorrente$/)); await flush(20); };
  const modalInput = (name) => document.querySelector(`form input[name="${name}"]`);
  /** Esc closes the form; a question about the typed data may come first, and is answered "Descartar". */
  const escapeAndDiscard = async () => {
    await B.act(async () => { w.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); });
    await flush(10);
    if (btn(/^Descartar$/)) await click(btn(/^Descartar$/));
    await flush(10);
  };
  /** Like escapeAndDiscard, but the question MUST come: a form with typed data that closes without asking fails here. */
  const escapeAndDiscardAsked = async () => {
    await B.act(async () => { w.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); });
    await flush(10);
    assert.ok(confirmShown(), 'closing a form with typed data asks first');
    await click(btn(/^Descartar$/));
    await flush(10);
  };

  as('P33-E20 "Nova recorrência" opens empty after a closed one that had typed data', async () => {
    globalThis.localStorage?.setItem?.('recurringTransactionsHelpSeen', 'true');
    w.localStorage.setItem('recurringTransactionsHelpSeen', 'true');
    await mountRecurring();
    await openNewRecurring();
    assert.ok(modalInput('description'), 'the form opened');
    await typeInto(modalInput('description'), 'Aluguel inventado');
    await typeInto(document.querySelector('form input[placeholder]:not([name])'), '15000');
    await escapeAndDiscardAsked();
    assert.equal(modalInput('description'), null, 'the form closed');
    await openNewRecurring();
    assert.equal(modalInput('description').value, '', 'the description is gone');
    assert.equal(document.querySelector('form input[type="hidden"][name="amount"]').value, '0', 'and so is the amount');
  });

  as('P33-E21 closing the recurrence form with typed data asks first', async () => {
    w.localStorage.setItem('recurringTransactionsHelpSeen', 'true');
    await mountRecurring();
    await openNewRecurring();
    await typeInto(modalInput('description'), 'Aluguel inventado');
    await B.act(async () => { w.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); });
    await flush(10);
    assert.ok(confirmShown(), 'the question is on screen');
    assert.ok(modalInput('description'), 'the form is still open');
  });

  // ---- the Android back button on the full form and the recurrence form (375 px) ----
  as('P33-B4 full form with typed data: back asks, back again keeps editing, back asks again; the form never closes by itself', async () => {
    await mountModal();
    await typeInto(document.querySelector('input[name="description"]'), 'Anotei algo');
    await pressBack();
    assert.ok(confirmShown(), 'first back: the question');
    await pressBack();
    assert.equal(confirmShown(), false);
    await pressBack();
    assert.ok(confirmShown(), 'second back: the question again');
    assert.equal(closes.n, 0, 'the form is still open');
    assert.equal(document.querySelector('input[name="description"]').value, 'Anotei algo');
  });

  as('P33-B5 recurrence form with typed data: the back button asks first instead of leaving the screen', async () => {
    w.localStorage.setItem('recurringTransactionsHelpSeen', 'true');
    await mountRecurring();
    await openNewRecurring();
    await typeInto(modalInput('description'), 'Aluguel inventado');
    await pressBack();
    assert.ok(confirmShown(), 'the question is on screen');
    assert.ok(modalInput('description'), 'the form is still open');
    await pressBack();
    assert.equal(confirmShown(), false, 'back on the question is "continuar editando"');
    await pressBack();
    assert.ok(confirmShown(), 'asks again');
    assert.equal(modalInput('description').value, 'Aluguel inventado');
  });

  as('P33-B6 recurrence form with nothing typed: the back button closes it and leaves no entry', async () => {
    w.localStorage.setItem('recurringTransactionsHelpSeen', 'true');
    await mountRecurring();
    await openNewRecurring();
    assert.ok(layerInHistory(), 'the open form owns an entry');
    await pressBack();
    assert.equal(modalInput('description'), null, 'closed');
    assert.equal(layerInHistory(), null);
  });

  // ---- "has typed data" in the full form: the amount, the refund mark, the reference month and the recurrence count ----
  const amountInput = () => document.querySelector('form input[inputmode="numeric"]');
  const tickBox = async (selector) => { await B.act(async () => { document.querySelector(selector).click(); }); await flush(10); };
  const STORED = { id: 'tx-1', householdId: 'h1', description: 'Compra inventada', amount: 120, type: 'EXPENSE', categoryName: 'GROCERIES', category: 'GROCERIES',
    accountId: 'acc-main', date: new Date(2026, 11, 5), paid: true, createdAt: new Date(2026, 11, 5), updatedAt: new Date(2026, 11, 5) };

  as('P33-H1 a new full form with only the amount typed asks before closing', async () => {
    await mountModal();
    await typeInto(amountInput(), '5'); // one key: the first digit of the amount
    await click(btn(/^Cancelar$/));
    assert.equal(closes.n, 0, 'not closed');
    assert.ok(confirmShown(), 'the amount alone counts as typed data');
  });

  as('P33-H2 editing a launch from 120,00 to another amount and cancelling asks; opened and cancelled untouched it does not', async () => {
    await mountModal({ transaction: STORED });
    await click(btn(/^Cancelar$/));
    assert.equal(closes.n, 1, 'untouched: closes at once');
    await unmount();
    await mountModal({ transaction: STORED });
    await typeInto(amountInput(), `${amountInput().value}5`); // one more key after 120,00: the amount changes
    await click(btn(/^Cancelar$/));
    assert.equal(closes.n, 0);
    assert.ok(confirmShown(), 'a changed amount asks');
  });

  as('P33-H3 only "É estorno" ticked asks before closing', async () => {
    await mountModal({ prefill: { type: 'INCOME' } });
    await tickBox('#refund-toggle');
    await click(btn(/^Cancelar$/));
    assert.equal(closes.n, 0);
    assert.ok(confirmShown());
  });

  as('P33-H4 only the reference month turned on asks before closing', async () => {
    await mountModal();
    assert.ok(document.querySelector('#reference-month-toggle'), 'the reference month switch is drawn');
    await tickBox('#reference-month-toggle');
    await click(btn(/^Cancelar$/));
    assert.equal(closes.n, 0);
    assert.ok(confirmShown());
  });

  as('P33-H5 only the recurrence box ticked asks before closing', async () => {
    await mountModal();
    await tickBox('#isRecurring');
    await click(btn(/^Cancelar$/));
    assert.equal(closes.n, 0);
    assert.ok(confirmShown());
  });
}
