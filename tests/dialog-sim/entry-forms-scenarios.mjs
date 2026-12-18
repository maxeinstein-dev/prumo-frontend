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
    { id: 'acc-card', householdId: 'h1', name: 'Cartao Teste', type: 'CREDIT', closingDay: 25, isActive: true, availableBalance: 1000, totalBalance: 1000 },
    { id: 'acc-cash', householdId: 'h1', name: 'Carteira', type: 'CASH', isActive: true, availableBalance: 200, totalBalance: 200 },
  ];

  let current = null;
  let restoreDom = null;
  const scrolled = [];
  let originalScroll;
  let originalMatchMedia;

  async function mountTree(buildElement, { recent = {}, householdLate = false, people = [], shared = false, wide = false } = {}) {
    document.body.innerHTML = '<div id="root"></div>';
    w.localStorage.clear();
    for (const [key, value] of Object.entries(recent)) w.localStorage.setItem(`prumo.addSheet.recent.h1.${key}`, JSON.stringify(value));
    restoreDom = lendDom(w);
    originalScroll = w.Element.prototype.scrollIntoView;
    // A phone width (375 px): useBackLayer only arms a layer below 768 px.
    originalMatchMedia = w.matchMedia;
    w.matchMedia = (query) => ({
      matches: !wide && query.includes('max-width: 767px'), media: query, onchange: null,
      addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {}, dispatchEvent: () => false,
    });
    scrolled.length = 0;
    w.Element.prototype.scrollIntoView = function scrollIntoViewSpy() { scrolled.push(this); };
    globalThis.__translations = ptBR;
    globalThis.__accountsPayload = { accounts: ACCOUNTS, totals: [] };
    globalThis.__toasts = [];
    globalThis.__households = shared ? [{ id: 'hp', name: 'Pessoal', role: 'OWNER', createdAt: '2025-01-01T00:00:00.000Z' }, { id: 'h1', name: 'Casa', role: 'OWNER', createdAt: '2026-01-01T00:00:00.000Z' }] : undefined;
    globalThis.__householdMembers = shared ? [{ id: 'm1', userId: 'u1', role: 'OWNER', user: { id: 'u1', email: 'a@teste.test' } }, { id: 'm2', userId: 'u2', role: 'EDITOR', user: { id: 'u2', email: 'b@teste.test' } }] : undefined;
    globalThis.__currentUser = { uid: 'u1' };
    globalThis.__defaultHousehold = householdLate ? undefined : 'h1'; // householdLate: the household arrives after the sheet opened
    globalThis.__household = { id: 'h1', name: 'Pessoal' };
    globalThis.__categoriesPayload = [];
    fake.calls = [];
    // The people of the household (P37 L3); every call to /people... is kept in fake.calls by the stub
    fake.people = async (method, url) => {
      if (method === 'GET' && url === '/people') return { status: 200, body: { success: true, data: people } };
      // P37 L2: the "Dividir" dialog opened after an edit reads the stored shares of the purchase
      // P46 #04: the read of the edited entry (its capture location); `globalThis.__entryRead` programs what it answers
      if (method === 'GET' && /^\/transactions\/[^/]+$/.test(url)) return { status: 200, body: { success: true, data: globalThis.__entryRead ?? {} } };
      if (method === 'GET' && /\/transactions\/[^/]+\/shares$/.test(url)) return { status: 200, body: { success: true, data: globalThis.__sharesOfEdited ?? { transactionId: 'tx-1', transactionAmount: 140, shares: [], myPart: 140 } } };
      return { status: 200, body: { success: true, data: {} } };
    };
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
    delete globalThis.__updateAnswer;
    delete globalThis.__updateError;
    delete globalThis.__sharesOfEdited;
    delete globalThis.__households;
    delete globalThis.__householdMembers;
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
      onOpenFullForm: (prefill) => { counts.fullForm += 1; counts.prefill = prefill; },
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

  // ---- P47 #19: the full form opens with the essentials; the rest is behind "Mais opções" --------------------------------
  const moreButton = () => document.querySelector('[data-testid="more-options-toggle"]');
  const moreBody = () => document.querySelector('[data-testid="more-options"]');
  const VALID = { type: 'EXPENSE', amount: 50, description: 'Conta inventada', category: 'GROCERIES', accountId: 'acc-main' };

  as('P47-19a the full form opens with the essentials; reference month, refund, installments and repeat are behind "Mais opções"', async () => {
    await mountModal({ prefill: VALID });
    assert.ok(moreButton(), 'no "Mais opções"');
    assert.equal(moreButton().getAttribute('aria-expanded'), 'false');
    const ref = document.querySelector('[data-testid="reference-month-field"]');
    assert.ok(ref && moreBody()?.contains(ref), 'the reference month is not behind "Mais opções"');
    assert.ok(moreBody().hidden, '"Mais opções" opens on its own on a new expense');
    await click(moreButton());
    assert.equal(moreButton().getAttribute('aria-expanded'), 'true');
    assert.ok(!moreBody().hidden, '"Mais opções" does not open with a tap');
  });

  as('P47-19b the body sent does not change: the same with "Mais opções" closed or opened', async () => {
    await mountModal({ prefill: VALID });
    await submitCreate();
    const closedBody = JSON.stringify(fake.calls.filter((c) => c.kind === 'create-transaction').map((c) => c.payload));
    await unmount();
    await mountModal({ prefill: VALID });
    await click(moreButton());
    await submitCreate();
    const openedBody = JSON.stringify(fake.calls.filter((c) => c.kind === 'create-transaction').map((c) => c.payload));
    assert.ok(closedBody.length > 2, 'nothing was created');
    assert.equal(openedBody, closedBody);
  });

  as('P47-19d a validation error in a field behind "Mais opções" (installments 0) opens it and the form scrolls to the error', async () => {
    await mountModal({ prefill: { ...VALID, accountId: 'acc-card' } });
    const field = document.querySelector('input[name="installments"]');
    assert.ok(field && moreBody().contains(field), 'no installments behind "Mais opções" on a card');
    await B.act(async () => {
      const setter = Object.getOwnPropertyDescriptor(w.HTMLInputElement.prototype, 'value').set;
      setter.call(field, '0');
      field.dispatchEvent(new w.Event('input', { bubbles: true }));
    });
    await flush(5);
    assert.ok(moreBody().hidden, 'precondition: "Mais opções" closed');
    await submitCreate();
    assert.ok(!moreBody().hidden, 'the error is hidden behind "Mais opções" (or the native check blocked the submit with nothing on the screen)');
    assert.ok(scrolled.length > 0 && moreBody().contains(scrolled[scrolled.length - 1]), 'the form did not scroll to the error of the installments');
  });

  as('P47-19c editing a lançamento that uses a field of "Mais opções" (a reference month) opens it on its own', async () => {
    await mountModal({ transaction: { ...STORED, competenceMonth: '2026-11' } });
    assert.ok(moreBody() && !moreBody().hidden, 'the reference month in use is hidden');
    // opened by itself, it still obeys the tap: it closes (and does not stay stuck open)
    await click(moreButton());
    assert.equal(moreButton().getAttribute('aria-expanded'), 'false', 'the button does nothing on a form opened by itself');
    assert.ok(moreBody().hidden);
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

  // ---- P37 L3: the split chosen in the sheet goes to the full form and is sent with the purchase ----
  const ANA = { id: 'p-ana', householdId: 'h1', name: 'Ana Teste', aliases: [], userId: null, isActive: true };
  const HALF = /^Metade com Ana Teste$/;
  const shareCalls = () => fake.calls.filter((c) => c.kind === 'people' && c.method === 'PUT' && /\/shares$/.test(c.url));
  const pressedPills = () => all('button').filter((b) => b.getAttribute('aria-pressed') === 'true').map((b) => (b.textContent ?? '').trim());
  const handOverFromSheet = async (choice) => {
    await mountSheet({ people: [ANA] });
    await typeInto(document.querySelector('input[aria-label="Valor"]'), '9000');
    await click(pill(choice));
    await click(all('button').find((b) => /Repetir|Parcelar/.test(b.textContent ?? '')));
    const handed = counts.prefill;
    await unmount();
    return { ...handed, category: 'GROCERIES' };
  };

  as('P37-L3-1 "Metade com Ana" chosen in the sheet reaches the full form (chosen there) and is sent with the purchase', async () => {
    const prefill = await handOverFromSheet(HALF);
    assert.equal(prefill.amount, 90, 'the amount of the sheet came along');
    await mountModal({ prefill }, { people: [ANA] });
    assert.ok(pressedPills().includes('Metade com Ana Teste'), 'the full form opens with the split already chosen');
    await submitCreate();
    assert.equal(fake.calls.filter((c) => c.kind === 'create-transaction').length, 1);
    const puts = shareCalls();
    assert.equal(puts.length, 1, 'the split is saved');
    assert.equal(puts[0].url, '/transactions/t-new/shares');
    assert.deepEqual(puts[0].payload, { direction: 'THEY_OWE_ME', strategy: 'equal', entries: [{ personId: 'p-ana' }] });
    assert.equal(closes.n, 1);
  });

  // P49 ticket 07: the purchase went in and its split was refused: the toast says it was posted and why the split was not
  const launchWithRefusedSplit = async (code, english, params) => {
    const prefill = await handOverFromSheet(HALF);
    await mountModal({ prefill }, { people: [ANA] });
    const base = fake.people;
    fake.people = async (method, url, payload) => {
      if (method === 'PUT' && /\/shares$/.test(url)) {
        throw B.ApiErrorLogic.toApiError(400, { success: false, error: { code, message: english, ...(params ? { params } : {}) } });
      }
      return base(method, url, payload);
    };
    await submitCreate();
    assert.equal(fake.calls.filter((c) => c.kind === 'create-transaction').length, 1, 'the purchase went in');
    return (globalThis.__toasts ?? []).map(([, m]) => m);
  };

  as('P49-07d "+" with "Metade com Ana" and the split refused (inactive person): "Lançado." and the reason, in Portuguese', async () => {
    const shown = await launchWithRefusedSplit('SPLIT_PERSON_INACTIVE', 'Ana Teste is inactive: reactivate the person before sharing with them', { name: 'Ana Teste' });
    assert.ok(shown.includes('Lançado. A pessoa Ana Teste está inativa: reative-a em Pessoas antes de dividir com ela.'), JSON.stringify(shown));
  });

  as('P49-07e "+" with the split refused by a code the app does not know: the posted sentence with the code', async () => {
    const shown = await launchWithRefusedSplit('SPLIT_SOMETHING_NEW', 'Some brand new refusal written in English');
    assert.ok(shown.includes('Lançado, mas a divisão não foi salva. Divida pelo Extrato. (código SPLIT_SOMETHING_NEW)'), JSON.stringify(shown));
  });

  as('P37-L3-2 a purchase opened in the full form with no split is sent with none', async () => {
    await mountModal({ prefill: { type: 'EXPENSE', amount: 50, description: 'Conta inventada', category: 'GROCERIES', accountId: 'acc-main' } }, { people: [ANA] });
    assert.ok(pressedPills().includes('Só meu'));
    await submitCreate();
    assert.equal(shareCalls().length, 0);
  });

  as('P37-L3-3 the split can be changed in the full form before sending', async () => {
    const prefill = await handOverFromSheet(HALF);
    await mountModal({ prefill }, { people: [ANA] });
    await click(pill(/^É de Ana Teste$/));
    await submitCreate();
    assert.deepEqual(shareCalls()[0].payload, { direction: 'THEY_OWE_ME', strategy: 'percent', entries: [{ personId: 'p-ana', percent: 100 }] });
  });

  as('P37-L3-4 in 3x the split is sent once, on the first installment, asking the server to repeat it on the three', async () => {
    const prefill = await handOverFromSheet(HALF);
    await mountModal({ prefill: { ...prefill, accountId: 'acc-card' } }, { people: [ANA] });
    await typeInto(document.querySelector('input[name="installments"]'), '3');
    await submitCreate();
    const created = fake.calls.filter((c) => c.kind === 'create-installments');
    assert.equal(created.length, 1);
    assert.equal(created[0].payload.installments, 3);
    assert.equal(fake.calls.filter((c) => c.kind === 'create-transaction').length, 0, 'no single purchase');
    const puts = shareCalls();
    assert.equal(puts.length, 1, 'one request splits the whole purchase');
    assert.equal(puts[0].url, '/transactions/ti-1/shares', 'on the first installment');
    assert.deepEqual(puts[0].payload, { direction: 'THEY_OWE_ME', strategy: 'equal', entries: [{ personId: 'p-ana' }], nextInstallments: true });
    assert.equal(closes.n, 1);
  });

  as('P37-L3-5 a split that fails after the purchase exists says so and does not hide the purchase', async () => {
    const prefill = await handOverFromSheet(HALF);
    await mountModal({ prefill }, { people: [ANA] });
    const answer = fake.people;
    fake.people = async (method, url, payload) => { if (method === 'PUT') throw new Error('falhou'); return answer(method, url, payload); };
    await submitCreate();
    assert.equal(fake.calls.filter((c) => c.kind === 'create-transaction').length, 1, 'the purchase was created once, not retried');
    assert.ok(globalThis.__toasts.some(([, m]) => /divisão não foi salva/.test(m)), JSON.stringify(globalThis.__toasts));
    assert.equal(closes.n, 1);
  });

  as('P37-L3-7 splitting among the household members drops the split with a person: one split only, and the user is told', async () => {
    const prefill = await handOverFromSheet(HALF);
    await mountModal({ prefill }, { people: [ANA], shared: true });
    assert.ok(pressedPills().includes('Metade com Ana Teste'), 'chosen before the members split is turned on');
    const toggle = document.querySelector('input[type="checkbox"][id*="split" i]') ?? [...document.querySelectorAll('input[type="checkbox"]')].find((el) => /dividir|split/i.test(el.closest('div')?.textContent ?? ''));
    assert.ok(toggle, 'the members split switch is drawn');
    await B.act(async () => { toggle.click(); });
    await flush(20);
    assert.equal(pill(HALF), undefined, 'the pills hide while the members split is on');
    await submitCreate();
    assert.equal(fake.calls.filter((c) => c.kind === 'create-transaction').length, 1);
    assert.equal(shareCalls().length, 0, 'no PUT /shares on top of the members split');
    assert.ok(globalThis.__toasts.some(([, m]) => /divisão com Ana Teste não foi aplicada/.test(m)), JSON.stringify(globalThis.__toasts));
  });

  as('P37-L3-8 a recurrence drops the split with a person too, and says so', async () => {
    const prefill = await handOverFromSheet(HALF);
    await mountModal({ prefill }, { people: [ANA] });
    await B.act(async () => { document.querySelector('#isRecurring').click(); });
    await flush(10);
    await submitCreate();
    assert.equal(fake.calls.filter((c) => c.kind === 'create-recurring').length, 1);
    assert.equal(shareCalls().length, 0);
    assert.ok(globalThis.__toasts.some(([, m]) => /divisão com Ana Teste não foi aplicada/.test(m)), JSON.stringify(globalThis.__toasts));
  });

  as('P37-L3-6 no pills in the full form for a transfer, a recurrence or when the household has no one to split with', async () => {
    await mountModal({ prefill: { type: 'EXPENSE', amount: 50, category: 'GROCERIES', accountId: 'acc-main' } }, { people: [] });
    assert.equal(pill(HALF), undefined);
    assert.equal(pill(/^Só meu$/), undefined);
    await unmount();
    await mountModal({ prefill: { type: 'EXPENSE', amount: 50, category: 'GROCERIES', accountId: 'acc-main' } }, { people: [ANA] });
    assert.ok(pill(/^Só meu$/));
    await B.act(async () => { document.querySelector('#isRecurring').click(); });
    await flush(10);
    assert.equal(pill(/^Só meu$/), undefined, 'a recurrence has its own default split');
  });

  // ---- "Nova recorrência" ----
  const mountRecurring = () => mountTree(() => B.createElement(B.RecurringTransactionsPage));
  const openNewRecurring = async () => { await click(btn(/^Nova Transação Recorrente$/)); await flush(20); };
  const modalInput = (name) => document.querySelector(`form input[name="${name}"]`);
  /** Esc closes the form; a question about the typed data may come first, and is answered "Descartar". */
  const _escapeAndDiscard = async () => {
    await B.act(async () => { w.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); });
    await flush(10);
    if (btn(/^Descartar$/)) await click(btn(/^Descartar$/));
    await flush(10);
  };
  /** Like _escapeAndDiscard, but the question MUST come: a form with typed data that closes without asking fails here. */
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

  // ---- P46 #04: an entry confirmed from a capture keeps where the phone was ----
  const mapLinks = () => all('a').filter((a) => a.textContent.trim() === 'Ver no mapa');
  const entryReads = () => fake.calls.filter((c) => c.method === 'GET' && /^\/transactions\/[^/]+$/.test(c.url));

  as('P46-04a editing an entry born from a capture with a location shows "Ver no mapa", opening the map at the point', async () => {
    globalThis.__entryRead = { ...STORED, captureLocation: { latitude: -10.123456, longitude: -30.654321, accuracyMeters: 12, locatedAt: '2026-12-05T12:00:04.000Z' } };
    try {
      await mountModal({ transaction: STORED });
      assert.deepEqual(entryReads().map((c) => c.url), ['/transactions/tx-1'], 'the entry is read once');
      const links = mapLinks();
      assert.equal(links.length, 1, 'the map link is shown');
      assert.equal(links[0].getAttribute('href'), 'https://www.google.com/maps/search/?api=1&query=-10.123456%2C-30.654321');
      assert.equal(links[0].getAttribute('target'), '_blank');
      assert.match(links[0].getAttribute('rel') || '', /noopener/);
    } finally { globalThis.__entryRead = undefined; }
  });

  as('P46-04b an entry without a capture location shows nothing about it, and a new entry never reads one', async () => {
    for (const captureLocation of [null, undefined]) {
      globalThis.__entryRead = { ...STORED, captureLocation };
      try {
        await mountModal({ transaction: STORED });
        assert.equal(mapLinks().length, 0);
        await unmount();
      } finally { globalThis.__entryRead = undefined; }
    }
    await mountModal();
    assert.equal(entryReads().length, 0, 'a new entry has nothing to read');
    assert.equal(mapLinks().length, 0);
  });

  // ---- P37 L2: editing the amount of a split purchase ----
  const SPLIT_STORED = { ...STORED, amount: 120, isSplit: false };
  const editAmountAndSave = async () => {
    await typeInto(amountInput(), '14000');
    await B.act(async () => { btn(/^Atualizar$/).click(); }); await flush(60);
  };
  const toastTexts = () => (globalThis.__toasts ?? []).map((t) => `${t[0]}: ${t[1]}`);
  const divideDialog = () => document.querySelector('#divide-dialog-title');

  as('P37-L2-E1 the server recalculated the parts: the user is told the part of Ana, and the form closes', async () => {
    globalThis.__updateAnswer = { sharesRecalculated: { amount: 140, myPart: 70, shares: [{ personId: 'p-ana', amount: 70 }] } };
    await mountModal({ transaction: SPLIT_STORED }, { people: [ANA] });
    await editAmountAndSave();
    assert.equal(updated().length, 1);
    assert.ok(toastTexts().includes('success: A parte de Ana Teste passou para R$ 70.00.'), toastTexts().join(' | '));
    assert.equal(divideDialog(), null, 'nothing to adjust');
    assert.equal(closes.n, 1);
  });

  as('P37-L2-E2 the parts did not follow: a warning says so and the division of that purchase opens; closing it closes the form', async () => {
    globalThis.__updateAnswer = { sharesOutOfSync: { amount: 140, theirTotal: 45, myPart: 95 } };
    globalThis.__sharesOfEdited = { transactionId: 'tx-1', transactionAmount: 140, shares: [{ id: 'sh-1', transactionId: 'tx-1', personId: 'p-ana', personName: 'Ana Teste', direction: 'THEY_OWE_ME', amount: 45, note: null, source: 'manual' }], myPart: 95 };
    await mountModal({ transaction: SPLIT_STORED }, { people: [ANA] });
    await editAmountAndSave();
    const warning = toastTexts().find((t) => t.startsWith('warning: '));
    assert.ok(warning, toastTexts().join(' | '));
    assert.match(warning, /não acompanhou/);
    assert.ok(divideDialog(), 'the division of the purchase is open');
    assert.equal(closes.n, 0, 'the form waits for the division');
    assert.ok(fake.calls.some((c) => c.kind === 'people' && c.method === 'GET' && c.url === '/transactions/tx-1/shares'), 'it reads the shares of the edited purchase');
    await click(btn(/^Cancelar$/));
    assert.equal(closes.n, 1, 'after the division the form closes');
  });

  as('P37-L2-E3 a mixed answer gives both: the recalculation notice and the division to adjust', async () => {
    globalThis.__updateAnswer = {
      sharesRecalculated: { amount: 140, myPart: 70, shares: [{ personId: 'p-ana', amount: 70 }] },
      sharesOutOfSync: { amount: 140, theirTotal: 70, myPart: 70 },
    };
    await mountModal({ transaction: SPLIT_STORED }, { people: [ANA] });
    await editAmountAndSave();
    assert.ok(toastTexts().some((t) => t.startsWith('success: A parte de Ana Teste')));
    assert.ok(toastTexts().some((t) => t.startsWith('warning: ')));
    assert.ok(divideDialog());
  });

  as('P37-L2-E4 the server refuses the new amount (400): its message is shown and the form stays open, no division', async () => {
    globalThis.__updateError = Object.assign(new Error('As partes não cabem no novo valor'), { status: 400 });
    await mountModal({ transaction: SPLIT_STORED }, { people: [ANA] });
    await editAmountAndSave();
    assert.ok(toastTexts().includes('error: As partes não cabem no novo valor'), toastTexts().join(' | '));
    assert.equal(closes.n, 0);
    assert.equal(divideDialog(), null);
    assert.ok(amountInput(), 'the form is still there to fix the amount');
  });

  as('P37-L2-E5 an edit with no shares in the answer says nothing about divisions', async () => {
    await mountModal({ transaction: SPLIT_STORED }, { people: [ANA] });
    await editAmountAndSave();
    assert.deepEqual(toastTexts(), ['success: Transação atualizada com sucesso!']);
    assert.equal(divideDialog(), null);
    assert.equal(closes.n, 1);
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

  // ---- the check before "Lançar" sends (summary with Confirmar / Voltar) ----
  const summary = () => document.querySelector('[role="alertdialog"][aria-labelledby="launch-summary-title"]');
  const summaryText = () => (summary()?.textContent ?? '').replace(/\s+/g, ' ');
  const created = () => fake.calls.filter((c) => c.kind === 'create-transaction');
  const updated = () => fake.calls.filter((c) => c.kind === 'update-transaction');
  const amountField = () => document.querySelector('input[aria-label="Valor"]');
  /** A valid expense: 12,34, the first category pill. Returns that pill's label. */
  const fillExpense = async () => {
    await typeInto(amountField(), '1234');
    const first = groupPills('Categoria')[0];
    const label = (first.textContent ?? '').trim();
    await click(first);
    return label;
  };
  const launch = () => click(btn(/^Lançar$/));
  const today = () => new Date().toLocaleDateString('pt-BR');
  const tickRefund = async () => { await B.act(async () => { document.querySelector('#refund-toggle').click(); }); await flush(10); };
  const confirmLaunch = async () => { await launch(); await B.act(async () => { btn(/^Confirmar$/).click(); }); await flush(40); };

  as('P33-S1 "Lançar" opens a summary with the right data and sends nothing', async () => {
    await mountSheet();
    const category = await fillExpense();
    await launch();
    assert.ok(summary(), 'the summary is on screen');
    const text = summaryText();
    assert.match(text, /Despesa/);
    assert.match(text, /R\$ 12,34/);
    assert.match(text, /Conta Principal/);
    assert.ok(text.includes(category), `the category (${category})`);
    assert.ok(text.includes(today()), 'the date');
    assert.match(text, /Pago/);
    assert.doesNotMatch(text, /Fatura/, 'not a card: no invoice line');
    assert.equal(created().length, 0, 'nothing was sent');
    assert.ok(btn(/^Confirmar$/) && btn(/^Voltar$/));
  });

  as('P33-S2 "Confirmar" sends once, even with a double tap', async () => {
    await mountSheet({ unmountOnClose: true });
    await fillExpense();
    await launch();
    await B.act(async () => {
      const button = btn(/^Confirmar$/);
      button.click();
      button.click();
    });
    await flush(40);
    assert.equal(created().length, 1, 'one request');
    assert.equal(counts.closed, 1, 'the sheet closed after saving');
  });

  as('P33-S3 "Voltar" returns to the sheet with everything filled', async () => {
    await mountSheet();
    const category = await fillExpense();
    await typeInto(document.querySelector('input[aria-label="Descrição"]'), 'Almoço inventado');
    await launch();
    await click(btn(/^Voltar$/));
    assert.equal(summary(), null, 'the summary is gone');
    assert.equal(amountField().value, '12,34');
    assert.equal(document.querySelector('input[aria-label="Descrição"]').value, 'Almoço inventado');
    assert.ok(groupPills('Categoria').some((b) => b.getAttribute('aria-pressed') === 'true' && (b.textContent ?? '').trim() === category));
    assert.equal(created().length, 0);
    assert.equal(counts.closed, 0);
  });

  as('P33-S4 the Android back on the summary closes only the summary; the sheet stays armed', async () => {
    await mountSheet();
    await fillExpense();
    await launch();
    await pressBack();
    assert.equal(summary(), null, 'the summary closed');
    assert.equal(amountField().value, '12,34', 'the sheet is still there, filled');
    assert.equal(counts.closed, 0);
    assert.equal(confirmShown(), false, 'and no "descartar" question yet');
    await pressBack();
    assert.ok(confirmShown(), 'the next back asks about discarding: the sheet kept its layer');
    assert.equal(counts.closed, 0);
  });

  as('P33-S5 an invalid sheet shows its error and does not open the summary', async () => {
    await mountSheet();
    await launch();
    assert.equal(summary(), null);
    assert.match(document.body.textContent ?? '', /Informe um valor maior que zero/);
    assert.equal(created().length, 0);
  });

  as('P33-S6 a card purchase tells the invoice it falls in; an income marked "É estorno" reads Estorno', async () => {
    await mountSheet({ recent: { 'EXPENSE.account': ['acc-card'] } });
    await fillExpense();
    await launch();
    const now = new Date();
    const onNext = now.getDate() >= 25; // the closing day (25) starts the next invoice
    const invoice = new Date(now.getFullYear(), now.getMonth() + (onNext ? 1 : 0), 1);
    const monthName = invoice.toLocaleDateString('pt-BR', { month: 'long' });
    assert.match(summaryText(), /Cartao Teste/);
    assert.ok(summaryText().includes(`Fatura de ${monthName} de ${invoice.getFullYear()}`), `the invoice line: ${summaryText()}`);
    await click(btn(/^Voltar$/));
    await click(pill(/^Receita$/));
    await tickRefund();
    await click(groupPills('Categoria')[0]);
    await launch();
    assert.match(summaryText(), /Estorno/);
  });

  // ---- refunds through the real forms (the quick sheet and the full form), not through the context ----
  const EXPENSE_CATEGORIES = ['GROCERIES', 'FOOD', 'TRANSPORTATION', 'HEALTHCARE', 'EDUCATION', 'ENTERTAINMENT', 'CLOTHING', 'ONLINE_SHOPPING', 'UTILITIES', 'RENT', 'OTHER'];

  as('P33-RF1 sheet: Receita + "É estorno" + a bank account sends an INCOME refund with the category of the purchase', async () => {
    await mountSheet({ unmountOnClose: true });
    await click(pill(/^Receita$/));
    await tickRefund();
    await typeInto(amountField(), '3000');
    await click(pill(/^Conta Principal$/));
    await click(groupPills('Categoria')[0]);
    await confirmLaunch();
    assert.equal(created().length, 1);
    const [sent] = created().map((c) => c.payload);
    assert.equal(sent.type, 'INCOME');
    assert.equal(sent.isRefund, true);
    assert.equal(sent.accountId, 'acc-main');
    assert.equal(sent.amount, 30);
    assert.ok(EXPENSE_CATEGORIES.includes(sent.categoryName), `an expense category, got ${sent.categoryName}`);
  });

  as('P33-RF2 sheet: a refund on a card picked by hand sends the card as the account', async () => {
    await mountSheet({ unmountOnClose: true });
    await click(pill(/^Receita$/));
    await tickRefund();
    await typeInto(amountField(), '3000');
    await click(pill(/Cartão de Crédito - Cartao Teste/));
    await click(groupPills('Categoria')[0]);
    await confirmLaunch();
    const [sent] = created().map((c) => c.payload);
    assert.equal(sent.type, 'INCOME');
    assert.equal(sent.isRefund, true);
    assert.equal(sent.accountId, 'acc-card');
  });

  const REFUND = { id: 'tx-r', householdId: 'h1', description: 'Estorno inventado', amount: 30, type: 'INCOME', isRefund: true, categoryName: 'GROCERIES', category: 'GROCERIES',
    accountId: 'acc-main', date: new Date(2026, 11, 5), paid: true, createdAt: new Date(2026, 11, 5), updatedAt: new Date(2026, 11, 5) };
  const chooseCategory = async (label) => {
    await click(all('button').find((b) => /^Categoria$/.test((b.textContent ?? '').trim())) ?? all('button').find((b) => /Supermercado|Salário/.test((b.textContent ?? '').trim())));
    await flush(10);
    await click(all('button').find((b) => (b.textContent ?? '').trim() === label));
  };
  const clickUpdate = async () => { await B.act(async () => { btn(/^Atualizar$/).click(); }); await flush(60); };

  as('P33-RF3 full form editing a stored refund: unticking "É estorno" sends isRefund false; left marked it stays a refund', async () => {
    await mountModal({ transaction: REFUND });
    assert.equal(document.querySelector('#refund-toggle').checked, true, 'the stored refund opens marked');
    await tickBox('#refund-toggle');
    assert.equal(document.querySelector('#refund-toggle').checked, false);
    await chooseCategory('Salário');
    await clickUpdate();
    assert.equal(updated().length, 1, 'one update');
    assert.equal(updated()[0].payload.isRefund, false, 'unticked: the mark is cleared');
    assert.equal(updated()[0].payload.type, 'INCOME');
    await unmount();
    fake.calls = [];
    await mountModal({ transaction: REFUND });
    await typeInto(document.querySelector('input[name="description"]'), 'Estorno inventado 2');
    await clickUpdate();
    assert.equal(updated().length, 1);
    assert.equal(updated()[0].payload.isRefund, true, 'left marked: stays a refund');
    assert.equal(updated()[0].payload.categoryName, 'GROCERIES', 'with the category of the purchase');
  });

  as('P33-RF4 full form editing a stored income: ticking "É estorno" and choosing the purchase category sends isRefund true', async () => {
    await mountModal({ transaction: { ...REFUND, isRefund: false, categoryName: 'SALARY', category: 'SALARY', description: 'Entrada inventada' } });
    assert.equal(document.querySelector('#refund-toggle').checked, false);
    await tickBox('#refund-toggle');
    await chooseCategory('Supermercado');
    await clickUpdate();
    assert.equal(updated().length, 1);
    assert.equal(updated()[0].payload.isRefund, true);
    assert.equal(updated()[0].payload.categoryName, 'GROCERIES');
  });
  // ---- P34 L3: an entry the server linked to a recurrence says so, with Desfazer ----
  const toasts = () => globalThis.__toasts.map((t) => t.join(' | '));
  const pressUndo = async () => {
    const action = (globalThis.__toastActions ?? []).at(-1);
    await B.act(async () => { action.onClick(); });
    await flush(30);
  };
  const withAnswer = async (answer, fn) => {
    fake.createAnswer = answer;
    globalThis.__toastActions = [];
    try { await fn(); } finally { fake.createAnswer = undefined; }
  };

  as('P34-L3-1 the sheet: an entry linked to a recurrence says "ligado a Aluguel (recorrente)" with Desfazer, and Desfazer calls the unlink route of that recurrence (never a bare PATCH)', async () => {
    await withAnswer({ id: 't-new', linkedRecurring: { id: 'r-aluguel', description: 'Aluguel', differentAccount: false } }, async () => {
      await mountSheet({ unmountOnClose: true });
      await fillExpense();
      await launch();
      await B.act(async () => { btn(/^Confirmar$/).click(); });
      await flush(40);
      assert.deepEqual(toasts(), ['success | Lançamento criado, ligado a Aluguel (recorrente) | Desfazer']);
      assert.equal(updated().length, 0, 'nothing is undone by itself');
      await pressUndo();
      assert.equal(updated().length, 0, 'no PATCH: that would leave the occurrence covered');
      assert.deepEqual(callsOf('unlink-occurrence').map((c) => c.payload), [{ recurringId: 'r-aluguel', transactionId: 't-new' }]);
    });
  });

  as('P34-L3-2 the sheet: a charge on another account adds "cobrado em outra conta"', async () => {
    await withAnswer({ id: 't-new', linkedRecurring: { id: 'r-servico', description: 'Servico Mensal', differentAccount: true } }, async () => {
      await mountSheet({ unmountOnClose: true });
      await fillExpense();
      await launch();
      await B.act(async () => { btn(/^Confirmar$/).click(); });
      await flush(40);
      assert.deepEqual(toasts(), ['success | Lançamento criado, ligado a Servico Mensal (recorrente), cobrado em outra conta | Desfazer']);
    });
  });

  as('P34-L3-3 the sheet: an entry not linked keeps the ordinary notice, with no button', async () => {
    await withAnswer({ id: 't-new', linkedRecurring: null }, async () => {
      await mountSheet({ unmountOnClose: true });
      await fillExpense();
      await launch();
      await B.act(async () => { btn(/^Confirmar$/).click(); });
      await flush(40);
      assert.deepEqual(toasts(), ['success | Transação criada com sucesso!']);
    });
  });

  as('P34-L3-4 the full form: the same notice and the same undo', async () => {
    await withAnswer({ id: 't-new', linkedRecurring: { id: 'r-aluguel', description: 'Aluguel', differentAccount: false } }, async () => {
      await mountModal({ prefill: { type: 'EXPENSE', amount: 50, description: 'Aluguel', category: 'GROCERIES', accountId: 'acc-main' } });
      await submitCreate();
      assert.deepEqual(toasts(), ['success | Lançamento criado, ligado a Aluguel (recorrente) | Desfazer']);
      await pressUndo();
      assert.equal(updated().length, 0);
      assert.deepEqual(callsOf('unlink-occurrence').map((c) => c.payload), [{ recurringId: 'r-aluguel', transactionId: 't-new' }]);
    });
  });
  // ---- P34 L3: "Já paguei" and "Pular este mês" on one occurrence ----
  const TARGET = { recurringId: 'r-aluguel', description: 'Aluguel', dueDate: '2026-12-08', frequency: 'MONTHLY', plannedAmount: 1500 };
  const mountOccurrence = (kind) => mountTree(() => B.createElement(B.OccurrenceActionDialog, { target: { ...TARGET, kind }, onClose: () => { counts.closed += 1; } }));
  const callsOf = (kind) => fake.calls.filter((c) => c.kind === kind);

  as('P34-L3-5 "Pular este mês" says which bill and which day, then skips that exact occurrence and closes', async () => {
    counts.closed = 0;
    await mountOccurrence('skip');
    const text = (document.body.textContent ?? '').replace(/\s+/g, ' ');
    assert.match(text, /Pular Aluguel de 08\/12\/2026\? Nenhum lançamento é criado e a próxima data passa para 08\/01\/2027\./);
    assert.equal(callsOf('skip-occurrence').length, 0, 'nothing is sent before the tap');
    await click(btn(/^Pular$/));
    await flush(30);
    assert.deepEqual(callsOf('skip-occurrence').map((c) => c.payload), [{ recurringId: 'r-aluguel', dueDate: '2026-12-08' }]);
    assert.equal(counts.closed, 1);
    assert.ok(toasts().some((t) => /Aluguel: pulado\. Próxima data 08\/01\/2027/.test(t)), 'the notice says where the recurrence moved to');
  });

  as('P34-L3-6 "Já paguei" lists the candidates; choosing one links it and closes', async () => {
    counts.closed = 0;
    fake.candidates = { dueDate: '2026-12-08', candidates: [
      { transactionId: 't-typed', description: 'Aluguel', amount: 1500, date: '2026-12-08', paid: false, accountName: 'Conta Principal', differentAccount: false },
      { transactionId: 't-card', description: 'Aluguel dez', amount: 1480, date: '2026-12-09', paid: true, accountName: 'Cartao Teste', differentAccount: true },
    ] };
    try {
      await mountOccurrence('paid');
      const list = document.querySelector('[data-testid="candidates"]');
      assert.ok(list, 'the short list is on screen');
      const rows = [...list.querySelectorAll('button')].map((b) => (b.textContent ?? '').replace(/\s+/g, ' ').trim());
      assert.deepEqual(rows, ['Aluguel08/12 · R$ 1500.00 · Conta Principal · pendente', 'Aluguel dez09/12 · R$ 1480.00 · Cartao Teste (outra conta) · pago']);
      await click(list.querySelectorAll('button')[0]);
      await flush(30);
      assert.deepEqual(callsOf('link-occurrence').map((c) => c.payload), [{ recurringId: 'r-aluguel', transactionId: 't-typed' }]);
      assert.equal(counts.closed, 1);
    } finally { fake.candidates = undefined; }
  });

  as('P34-L3-7 "Já paguei" with no candidate offers only "Lançar agora" with the planned amount, which pays the next occurrence', async () => {
    counts.closed = 0;
    await mountOccurrence('paid');
    assert.ok(document.querySelector('[data-testid="no-candidates"]'), 'says there is nothing similar');
    await click(btn(/^Lançar agora, R\$ 1500\.00 \(valor previsto\)$/));
    await flush(30);
    assert.deepEqual(callsOf('pay-next').map((c) => c.payload), [{ recurringId: 'r-aluguel' }]);
    assert.equal(counts.closed, 1);
  });

  as('P34-L3-8 a refusal from the server (409) keeps the dialog open and shows the message', async () => {
    counts.closed = 0;
    fake.failNext = 'This occurrence was already generated, paid or skipped';
    await mountOccurrence('skip');
    await click(btn(/^Pular$/));
    await flush(30);
    assert.equal(counts.closed, 0, 'still open');
    assert.match(document.body.textContent ?? '', /already generated, paid or skipped/);
  });

  // ---- P49 ticket 11: the refusals of one occurrence come with their own code; the dialog shows the app's text ----
  const coded = (status, code, params) => B.ApiErrorLogic.toApiError(status, { success: false, error: { code, message: 'SERVER SENTENCE NEVER SHOWN', ...(params ? { params } : {}) } });
  const bodyText = () => (document.body.textContent ?? '').replace(/\s+/g, ' ');

  as('P49-11a "Pular" refused with RECURRING_OCCURRENCE_MOVED: the dialog stays open with the app text, never the server sentence', async () => {
    counts.closed = 0;
    fake.failNext = coded(409, 'RECURRING_OCCURRENCE_MOVED');
    await mountOccurrence('skip');
    await click(btn(/^Pular$/));
    await flush(30);
    assert.equal(counts.closed, 0, 'still open');
    assert.match(bodyText(), /Essa conta já foi lançada, paga ou pulada\. Atualize o Fluxo\./);
    assert.ok(!/SERVER SENTENCE/.test(bodyText()));
    assert.ok(toasts().some((t) => /^error \| Essa conta já foi lançada, paga ou pulada/.test(t)), toasts().join(' / '));
  });

  as('P49-11b "Lançar agora" refused with RECURRING_NEXT_TOO_FAR says the next bill is more than a month ahead', async () => {
    counts.closed = 0;
    fake.failNext = coded(409, 'RECURRING_NEXT_TOO_FAR');
    await mountOccurrence('paid');
    await click(btn(/^Lançar agora, R\$ 1500\.00 \(valor previsto\)$/));
    await flush(30);
    assert.equal(counts.closed, 0);
    assert.match(bodyText(), /A próxima conta desta recorrência vence daqui a mais de um mês/);
  });

  as('P49-11c "Já paguei" with an entry dated far from the due day: RECURRING_LINK_TOO_FAR, in the app words', async () => {
    counts.closed = 0;
    fake.candidates = { dueDate: '2026-12-08', candidates: [
      { transactionId: 't-typed', description: 'Aluguel', amount: 1500, date: '2026-12-08', paid: false, accountName: 'Conta Principal', differentAccount: false },
    ] };
    fake.failNext = coded(400, 'RECURRING_LINK_TOO_FAR');
    try {
      await mountOccurrence('paid');
      await click(document.querySelector('[data-testid="candidates"]').querySelectorAll('button')[0]);
      await flush(30);
      assert.equal(counts.closed, 0);
      assert.match(bodyText(), /Este lançamento está longe demais do vencimento/);
    } finally { fake.candidates = undefined; }
  });

  as('P49-11d a generic CONFLICT (another area, no code yet) keeps the sentence of the dialog', async () => {
    counts.closed = 0;
    fake.failNext = coded(409, 'CONFLICT');
    await mountOccurrence('skip');
    await click(btn(/^Pular$/));
    await flush(30);
    assert.match(bodyText(), /Não foi possível concluir\. Tente de novo\./);
  });

  // ---- P44 L6: "Quem pagou" (an expense another person paid has no account; the server keeps the share "I owe") ----
  const ME = { id: 'p-eu', householdId: 'h1', name: 'Visitante Teste', aliases: [], userId: 'u1', isActive: true, isMe: true };
  const payerGroup = () => document.querySelector('[role="group"][aria-label="Quem pagou"]');
  const payerPills = () => [...(payerGroup()?.querySelectorAll('button') ?? [])].map((b) => (b.textContent ?? '').trim());
  const payerCalls = () => fake.calls.filter((c) => c.kind === 'people' && c.method === 'PUT' && /\/payer$/.test(c.url));
  const PEOPLE = [ME, ANA];
  const updatePill = () => btn(/^Atualizar$/);
  const submitUpdate = async () => { await B.act(async () => { updatePill().click(); }); await flush(60); };
  const programPayer = (answer) => {
    const base = fake.people;
    fake.people = async (method, url, payload) => {
      if (method === 'PUT' && /\/payer$/.test(url)) return { status: 200, body: { success: true, data: typeof answer === 'function' ? answer(payload) : answer } };
      return base(method, url, payload);
    };
  };

  as('P44-L6-1 sheet: the row "Quem pagou" offers "Eu" and the active people, only for an expense', async () => {
    await mountSheet({ people: PEOPLE });
    assert.deepEqual(payerPills(), ['Eu', 'Ana Teste'], '"you" is not offered as a payer');
    assert.deepEqual(pressedIn('Quem pagou'), ['Eu']);
    await click(pill(/^Receita$/));
    assert.equal(payerGroup(), null, 'an income has no payer');
  });

  as('P44-L6-2 sheet: without any other active person the row is not drawn', async () => {
    await mountSheet({ people: [ME] });
    assert.equal(payerGroup(), null);
  });

  as('P44-L6-3 sheet: a person chosen hides the account, the situation and the split; "Eu" brings them back', async () => {
    await mountSheet({ people: PEOPLE });
    assert.ok(groupPills('Pago com').length > 0);
    await click(pill(/^Ana Teste$/));
    assert.equal(groupPills('Pago com').length, 0, 'no account');
    assert.equal(groupPills('Situação').length, 0, 'no situation');
    assert.equal(document.querySelector('[data-testid="quick-split"]'), null, 'no split');
    assert.match(btn(/Repetir/)?.textContent ?? '', /^Repetir/, 'only repeat is offered');
    await click(pill(/^Eu$/));
    assert.ok(groupPills('Pago com').length > 0);
    assert.ok(groupPills('Situação').length > 0);
  });

  as('P44-L6-4 sheet: the check says "pago por X, você deve X" with no account row, and sends paidByPersonId with no accountId', async () => {
    await mountSheet({ people: PEOPLE, unmountOnClose: true });
    await fillExpense();
    await click(pill(/^Ana Teste$/));
    await launch();
    const text = summaryText();
    assert.match(text, /Pago por Ana Teste, você deve Ana Teste/);
    assert.doesNotMatch(text, /Conta Principal/, 'no account in the check');
    assert.equal(created().length, 0);
    await B.act(async () => { btn(/^Confirmar$/).click(); });
    await flush(40);
    assert.equal(created().length, 1);
    const body = created()[0].payload;
    assert.equal(body.paidByPersonId, 'p-ana');
    assert.equal('accountId' in body, false, 'no account is sent (nor the first one by default)');
    assert.equal(body.paid, true);
    assert.equal(counts.closed, 1);
  });

  as('P44-L6-5 sheet: "Repetir" hands the person to the full form, with no account', async () => {
    await mountSheet({ people: PEOPLE });
    await typeInto(document.querySelector('input[aria-label="Valor"]'), '6000');
    await click(pill(/^Ana Teste$/));
    await click(btn(/Repetir/));
    assert.equal(counts.prefill.paidByPersonId, 'p-ana');
    assert.equal(counts.prefill.accountId, '');
    assert.equal(counts.prefill.amount, 60);
  });

  as('P44-L6-6 full form (new): with a person the account and the split are gone and the purchase goes with paidByPersonId', async () => {
    await mountModal({ prefill: { type: 'EXPENSE', amount: 60, description: 'Conta inventada', category: 'GROCERIES', accountId: '', paidByPersonId: 'p-ana' } }, { people: PEOPLE });
    assert.deepEqual(pressedIn('Quem pagou'), ['Ana Teste']);
    assert.equal(document.querySelector('[data-testid="select-combobox"]') === null || ![...document.querySelectorAll('label')].some((l) => /^Conta$/.test((l.textContent ?? '').trim())), true, 'no account field');
    assert.equal(document.querySelector('[data-testid="quick-split"]'), null, 'no split pills');
    await submitCreate();
    assert.equal(created().length, 1);
    assert.equal(created()[0].payload.paidByPersonId, 'p-ana');
    assert.equal('accountId' in created()[0].payload, false);
    assert.equal(closes.n, 1);
  });

  as('P44-L6-7 full form (new): choosing the payer in the form and going back to "Eu" restores the account', async () => {
    await mountModal({ prefill: { type: 'EXPENSE', amount: 60, description: 'Conta inventada', category: 'GROCERIES', accountId: 'acc-main' } }, { people: PEOPLE });
    await click(pill(/^Ana Teste$/));
    await click(pill(/^Eu$/));
    await submitCreate();
    assert.equal(created()[0].payload.accountId, 'acc-main');
    assert.equal('paidByPersonId' in created()[0].payload, false);
  });

  as('P44-L6-8 edit: choosing a person shows the preview of the balance (dryRun) before saving, and saves through the payer route', async () => {
    await mountModal({ transaction: STORED }, { people: PEOPLE });
    programPayer((payload) => ({ dryRun: payload.dryRun === true, changed: true, accounts: [{ accountId: 'acc-main', name: 'Conta Principal', before: 960, after: 1000 }], share: { personId: 'p-ana', direction: 'I_OWE_THEM', amount: 120 } }));
    assert.deepEqual(pressedIn('Quem pagou'), ['Eu']);
    await click(pill(/^Ana Teste$/));
    await flush(30);
    assert.deepEqual(payerCalls().map((c) => c.payload), [{ paidByPersonId: 'p-ana', dryRun: true }], 'only the preview so far');
    assert.match(document.body.textContent ?? '', /O saldo de Conta Principal volta a ser R\$\s?1[.,]?000[.,]00/);
    await submitUpdate();
    assert.deepEqual(payerCalls().map((c) => c.payload), [{ paidByPersonId: 'p-ana', dryRun: true }, { paidByPersonId: 'p-ana' }]);
    assert.equal(updated().length, 1);
    assert.equal('accountId' in updated()[0].payload, false, 'the edit does not send the account of a row that lost it');
    assert.equal(closes.n, 1);
  });

  as('P44-L6-9 edit: a row that already has a payer opens with it chosen and no account; going back to "Eu" needs the account', async () => {
    const PAID_BY = { ...STORED, accountId: undefined, paidByPersonId: 'p-ana', paidByPersonName: 'Ana Teste' };
    await mountModal({ transaction: PAID_BY }, { people: PEOPLE });
    programPayer({ dryRun: true, changed: true, accounts: [{ accountId: 'acc-main', name: 'Conta Principal', before: 1000, after: 880 }], share: null });
    assert.deepEqual(pressedIn('Quem pagou'), ['Ana Teste']);
    await click(pill(/^Eu$/));
    await flush(10);
    await submitUpdate();
    assert.match(document.body.textContent ?? '', /selecione uma conta/i, 'the form asks for the account that paid');
    assert.equal(payerCalls().filter((c) => !c.payload.dryRun).length, 0, 'nothing was converted');
    assert.equal(closes.n, 0);
    const select = all('select[data-testid="select-combobox"]').find((el) => [...el.options].some((o) => o.value === 'acc-main'));
    await B.act(async () => { const set = Object.getOwnPropertyDescriptor(w.HTMLSelectElement.prototype, 'value').set; set.call(select, 'acc-main'); select.dispatchEvent(new w.Event('change', { bubbles: true })); });
    await flush(30);
    assert.deepEqual(payerCalls().map((c) => c.payload), [{ paidByPersonId: null, accountId: 'acc-main', dryRun: true }]);
    assert.match(document.body.textContent ?? '', /O saldo de Conta Principal passa a ser R\$\s?880[.,]00/);
    await submitUpdate();
    assert.deepEqual(payerCalls().map((c) => c.payload).pop(), { paidByPersonId: null, accountId: 'acc-main' });
    assert.equal(closes.n, 1);
  });

  as('P44-L6-10 edit with the same payer never calls the payer route', async () => {
    programPayer({});
    await mountModal({ transaction: STORED }, { people: PEOPLE });
    await typeInto(amountInput(), `${amountInput().value}5`);
    await submitUpdate();
    assert.equal(payerCalls().length, 0);
    assert.equal(updated().length, 1);
  });

  as('P44-L6-11 edit: an income or an installment has no "Quem pagou"', async () => {
    await mountModal({ transaction: { ...STORED, type: 'INCOME', categoryName: 'SALARY', category: 'SALARY' } }, { people: PEOPLE });
    assert.equal(payerGroup(), null);
    await unmount();
    await mountModal({ transaction: { ...STORED, installmentNumber: 2, totalInstallments: 3, installmentId: 'inst-1' } }, { people: PEOPLE });
    assert.equal(payerGroup(), null);
  });

  as('P44-L6-12 edit: when the server refuses the conversion (409) the message is shown and the form stays open', async () => {
    const base = fake.people;
    await mountModal({ transaction: STORED }, { people: PEOPLE });
    programPayer({ dryRun: true, changed: true, accounts: [], share: null });
    await click(pill(/^Ana Teste$/));
    await flush(20);
    // As the interceptor builds it (P49 ticket 01): the server's English stays in serverMessage, the toast is the app's.
    fake.people = async (method, url, payload) => {
      if (method === 'PUT' && /\/payer$/.test(url)) {
        throw B.ApiErrorLogic.toApiError(409, { success: false, error: { code: 'CONFLICT', message: 'This expense came from the bank' } });
      }
      return base(method, url, payload);
    };
    await submitUpdate();
    assert.equal(closes.n, 0);
    assert.equal(updated().length, 0, 'the rest of the edit waits for the conversion');
    assert.ok(globalThis.__toasts.some(([, m]) => m === 'Isso mudou ou já existe. Atualize a tela e tente de novo.'), JSON.stringify(globalThis.__toasts));
    assert.ok(!globalThis.__toasts.some(([, m]) => /came from the bank/.test(m)), JSON.stringify(globalThis.__toasts));
  });

  // P49 ticket 01: the fake answers as the interceptor builds the error (utils/apiError.ts › toApiError).
  const refusePayer = async (code, english, { status = 409, params } = {}) => {
    const base = fake.people;
    await mountModal({ transaction: STORED }, { people: PEOPLE });
    programPayer({ dryRun: true, changed: true, accounts: [], share: null });
    await click(pill(/^Ana Teste$/));
    await flush(20);
    fake.people = async (method, url, payload) => {
      if (method === 'PUT' && /\/payer$/.test(url) && !payload?.dryRun) {
        throw B.ApiErrorLogic.toApiError(status, { success: false, error: { code, message: english, ...(params ? { params } : {}) } });
      }
      return base(method, url, payload);
    };
    await submitUpdate();
    assert.equal(closes.n, 0, 'the form stays open');
    const shown = globalThis.__toasts.map(([, m]) => m).join(' | ') + ' ' + document.body.textContent;
    assert.ok(!shown.includes(english.slice(0, 30)), `the server's sentence reached the screen: ${shown.slice(0, 200)}`);
    return globalThis.__toasts.map(([, m]) => m);
  };

  as('P49-01 the server refuses "Quem pagou" with PAYER_FROM_BANK (purchase from the bank): the screen says it in Portuguese by the code, never the English', async () => {
    const toasts = await refusePayer('PAYER_FROM_BANK', 'This expense came from the bank or from a notification: the money really left the account');
    assert.ok(toasts.includes(ptBR.err_PAYER_FROM_BANK), JSON.stringify(toasts));
  });

  as('P49-03 the server refuses "Quem pagou" for an inactive person: the screen names the person from params', async () => {
    const toasts = await refusePayer('PAYER_PERSON_INACTIVE', 'Ana Teste is inactive: reactivate the person before choosing them as who paid', { status: 400, params: { name: 'Ana Teste' } });
    assert.ok(toasts.includes(ptBR.err_PAYER_PERSON_INACTIVE.replace('{name}', 'Ana Teste')), JSON.stringify(toasts));
  });

  as('P49-02 a refusal with a code the app does not know yet: the sentence of the form with the code, no English', async () => {
    const toasts = await refusePayer('PAYER_SOMETHING_NEW', 'Some brand new refusal written in English by the server');
    // P49 ticket 04: the save uses getErrorMessage with the form's own sentence (before: "Não foi possível concluir.")
    assert.ok(toasts.includes(`${ptBR.statementSaveFailed} (código PAYER_SOMETHING_NEW)`), JSON.stringify(toasts));
  });

  // ---- P49 ticket 04: the refusals of creating a transaction come with their own code ----
  const ENGLISH_04 = 'Some server sentence in English that never reaches the screen';
  const refuseCreate = (status, code, params) => {
    fake.createError = B.ApiErrorLogic.toApiError(status, { success: false, error: { code, message: ENGLISH_04, ...(params ? { params } : {}) } });
  };
  const toastMessages04 = () => globalThis.__toasts.map(([, m]) => m);
  const noEnglish = () => {
    const shown = toastMessages04().join(' | ') + ' ' + document.body.textContent;
    assert.ok(!shown.includes(ENGLISH_04.slice(0, 30)), `the server's sentence reached the screen: ${shown.slice(0, 200)}`);
  };

  as('P49-04a the full form: the server refuses a refund on an expense (TRANSACTION_REFUND_ONLY_INCOME): the app text, the form stays open', async () => {
    await mountModal({ prefill: VALID });
    refuseCreate(400, 'TRANSACTION_REFUND_ONLY_INCOME');
    await submitCreate();
    assert.equal(closes.n, 0, 'the form stays open');
    assert.ok(toastMessages04().includes(ptBR.err_TRANSACTION_REFUND_ONLY_INCOME), JSON.stringify(toastMessages04()));
    noEnglish();
  });

  as('P49-04b the full form: a code the app does not know yet shows the sentence of the form with the code', async () => {
    await mountModal({ prefill: VALID });
    refuseCreate(400, 'TRANSACTION_SOMETHING_NEW');
    await submitCreate();
    assert.ok(toastMessages04().includes(`${ptBR.statementSaveFailed} (código TRANSACTION_SOMETHING_NEW)`), JSON.stringify(toastMessages04()));
    noEnglish();
  });

  as('P49-04c the sheet: the server refuses a category that is gone (CATEGORY_UNAVAILABLE): the app text', async () => {
    await mountSheet();
    await fillExpense();
    refuseCreate(400, 'CATEGORY_UNAVAILABLE');
    await confirmLaunch();
    assert.ok(toastMessages04().includes(ptBR.err_CATEGORY_UNAVAILABLE), JSON.stringify(toastMessages04()));
    noEnglish();
  });

  as('P49-04d the sheet: a code the app does not know yet shows the sentence of the sheet with the code', async () => {
    await mountSheet();
    await fillExpense();
    refuseCreate(400, 'TRANSACTION_SOMETHING_NEW');
    await confirmLaunch();
    assert.ok(toastMessages04().includes(`${ptBR.statementSaveFailed} (código TRANSACTION_SOMETHING_NEW)`), JSON.stringify(toastMessages04()));
  });

  // P49 ticket 10: the server refuses a transfer for lack of balance (the balance moved since the screen read it). The
  // toast is the app's text with the available money from params, formatted; the form stays open.
  as('P49-10 a transfer refused with ACCOUNT_INSUFFICIENT_BALANCE says the available balance from params, formatted as money', async () => {
    fake.createError = B.ApiErrorLogic.toApiError(400, { success: false, error: { code: 'ACCOUNT_INSUFFICIENT_BALANCE', message: 'Insufficient available balance', params: { available: 1234.5 } } });
    try {
      await mountModal({ prefill: { type: 'TRANSFER', amount: 50, description: 'Transferencia inventada', fromAccountId: 'acc-main', toAccountId: 'acc-cash' } });
      await submitCreate();
    } finally { fake.createError = undefined; }
    assert.equal(fake.calls.filter((c) => c.kind === 'create-transfer').length, 1, 'the transfer reached the server');
    const toasts = globalThis.__toasts.map(([, m]) => m);
    assert.ok(toasts.includes(ptBR.err_ACCOUNT_INSUFFICIENT_BALANCE?.replace('{available:money}', 'R$ 1.234,50')), JSON.stringify(toasts));
    assert.ok(!toasts.some((m) => /Insufficient|1234\.5\b|\{/.test(m)), JSON.stringify(toasts));
  });

  // ---- P44 L7: the baixa of an occurrence with a payer, and "Quem paga" on a recurrence ----
  const OCCURRENCE = { id: 'tx-p', description: 'Conta de agua', amount: 44.2, paid: false, paidByPersonId: 'p-ana', paidByPersonName: 'Ana Teste' };
  const settleCalls = () => fake.calls.filter((c) => c.kind === 'people' && c.method === 'POST' && /\/settle-payer$/.test(c.url));
  const settleClosed = { n: 0 };
  const mountSettle = async (extra) => {
    settleClosed.n = 0;
    await mountTree(() => B.createElement(B.SettlePayerDialog, { transaction: OCCURRENCE, onClose: () => { settleClosed.n += 1; } }), { people: PEOPLE });
    if (extra) extra();
  };
  const whoPressed = () => pressedIn('Quem pagou este mês');
  const settleText = () => (document.querySelector('[data-testid="settle-sentence"]')?.textContent ?? '').replace(/\s+/g, ' ');
  const amountOfSettle = () => document.querySelector('#settle-amount');
  const pickSettleAccount = async (id) => {
    const select = document.querySelector('#settle-account');
    await B.act(async () => { const set = Object.getOwnPropertyDescriptor(w.HTMLSelectElement.prototype, 'value').set; set.call(select, id); select.dispatchEvent(new w.Event('change', { bubbles: true })); });
    await flush(10);
  };

  as('P44-L7-1 the baixa opens with "Ana Teste pagou" and the expected amount (the user part); confirming sends payer person with no account', async () => {
    assert.ok(B.SettlePayerDialog, 'the dialog exists');
    await mountSettle();
    assert.deepEqual(whoPressed(), ['Ana Teste pagou']);
    assert.equal(amountOfSettle().value, '44,20');
    assert.equal(document.querySelector('#settle-account'), null, 'no account when the person paid');
    assert.equal(settleText(), 'Ana Teste pagou. Entra a sua parte, R$ 44,20, e você deve R$ 44,20 a Ana Teste. Nenhuma conta muda.');
    assert.equal(settleCalls().length, 0, 'nothing is sent before the tap');
    await click(btn(/^Dar baixa$/));
    await flush(30);
    assert.deepEqual(settleCalls().map((c) => [c.url, c.payload]), [['/transactions/tx-p/settle-payer', { payer: 'person', amount: 44.2 }]]);
    assert.equal(settleClosed.n, 1);
  });

  as('P44-L7-2 "Eu paguei" suggests twice the expected amount, asks for the account and sends the whole bill with the account', async () => {
    assert.ok(B.SettlePayerDialog, 'the dialog exists');
    await mountSettle();
    await click(btn(/^Eu paguei$/));
    assert.deepEqual(whoPressed(), ['Eu paguei']);
    assert.equal(amountOfSettle().value, '88,40', 'twice the expected, editable');
    await click(btn(/^Dar baixa$/));
    assert.match(document.body.textContent ?? '', /Escolha a conta/);
    assert.equal(settleCalls().length, 0, 'no account: nothing is sent');
    await pickSettleAccount('acc-main');
    assert.equal(settleText(), 'Você paga R$ 88,40 pela conta Conta Principal. Ana Teste fica devendo R$ 44,20 a você (50%).');
    await click(btn(/^Dar baixa$/));
    await flush(30);
    assert.deepEqual(settleCalls().map((c) => c.payload), [{ payer: 'me', amount: 88.4, accountId: 'acc-main' }]);
    assert.equal(settleClosed.n, 1);
  });

  as('P44-L7-3 the total of the bill can be edited before the baixa', async () => {
    assert.ok(B.SettlePayerDialog, 'the dialog exists');
    await mountSettle();
    await click(btn(/^Eu paguei$/));
    await pickSettleAccount('acc-main');
    await typeInto(amountOfSettle(), '10000');
    await click(btn(/^Dar baixa$/));
    await flush(30);
    assert.deepEqual(settleCalls().map((c) => c.payload), [{ payer: 'me', amount: 100, accountId: 'acc-main' }]);
  });

  as('P44-L7-4 a refusal of the server keeps the dialog open with the message', async () => {
    assert.ok(B.SettlePayerDialog, 'the dialog exists');
    await mountSettle();
    const base = fake.people;
    fake.people = async (method, url, payload) => {
      if (method === 'POST' && /settle-payer$/.test(url)) throw Object.assign(new Error('Remove the split of this expense before settling who paid'), { status: 409 });
      return base(method, url, payload);
    };
    await click(btn(/^Dar baixa$/));
    await flush(30);
    assert.equal(settleClosed.n, 0);
    assert.match(document.body.textContent ?? '', /Remove the split of this expense/);
  });

  as('P44-L7-5 the full form: with a recurrence the row reads "Quem paga", the account stays as the reference and the body carries the payer', async () => {
    await mountModal({ prefill: { type: 'EXPENSE', amount: 44.2, description: 'Conta de agua', category: 'UTILITIES', accountId: 'acc-main', paidByPersonId: 'p-ana' } }, { people: PEOPLE });
    assert.deepEqual(pressedIn('Quem pagou'), ['Ana Teste']);
    await tickBox('#isRecurring');
    assert.equal(payerGroup(), null, 'the row changed its name');
    assert.deepEqual(pressedIn('Quem paga'), ['Ana Teste']);
    assert.ok(document.querySelector('[data-testid="select-combobox"]'), 'the account (reference) is back');
    await submitCreate();
    const made = fake.calls.filter((c) => c.kind === 'create-recurring');
    assert.equal(made.length, 1);
    assert.equal(made[0].payload.paidByPersonId, 'p-ana');
    assert.equal(made[0].payload.accountId, 'acc-main');
    assert.equal(fake.calls.filter((c) => c.kind === 'create-transaction').length, 0);
  });

  as('P44-L7-6 the recurrence form: "Quem paga" with a person calls the account "de referência" and takes the default split away', async () => {
    w.localStorage.setItem('recurringTransactionsHelpSeen', 'true');
    await mountTree(() => B.createElement(B.RecurringTransactionsPage), { people: PEOPLE });
    await openNewRecurring();
    assert.deepEqual([...document.querySelectorAll('[role="group"][aria-label="Quem paga"] button')].map((b) => (b.textContent ?? '').trim()), ['Eu', 'Ana Teste']);
    assert.match(document.body.textContent ?? '', /Dividir com/, 'the default split is offered while "Eu" pays');
    await click(pill(/^Ana Teste$/));
    assert.match(document.body.textContent ?? '', /Conta de referência \(não é debitada\)/);
    assert.doesNotMatch(document.body.textContent ?? '', /Dividir com/, 'the default split is gone');
    await click(pill(/^Eu$/));
    assert.match(document.body.textContent ?? '', /Dividir com/);
  });

  // ---- P47 #23: the "+" of a new launch, the same at both widths -----------------------------------------------------
  for (const wide of [false, true]) {
    const suffix = wide ? ' (computer)' : '';
    as(`P47-23a the "+" opens the add sheet; Esc closes it and the focus comes back to the "+"${suffix}`, async () => {
      assert.ok(B.AddTransactionLauncher, 'no launcher of the "+" to mount');
      await mountTree(() => B.createElement(B.AddTransactionLauncher, { className: 'fixed' }), { wide });
      const plus = document.querySelector('button[aria-label="Adicionar lançamento"]');
      assert.ok(plus, 'no "+" named "Adicionar lançamento"');
      plus.focus();
      await click(plus);
      await flush(20);
      const sheet = document.querySelector('[role="dialog"][aria-labelledby="add-sheet-title"]');
      assert.ok(sheet, 'the "+" did not open the add sheet');
      await B.act(async () => { w.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); });
      await flush(20);
      assert.equal(document.querySelector('[aria-labelledby="add-sheet-title"]'), null, 'Esc did not close the sheet');
      assert.ok(document.activeElement === plus, `the focus did not come back to the "+" (${document.activeElement?.tagName})`);
    });

    as(`P47-23b Ctrl+K "Nova transação" opens the same add sheet, on the screen where it was asked${suffix}`, async () => {
      await mountTree(() => B.createElement(B.AddTransactionLauncher, { className: 'fixed' }), { wide });
      const open = globalThis.__handlers?.newTransaction;
      assert.equal(typeof open, 'function', 'the "+" did not give Ctrl+K a way to open the sheet');
      await B.act(async () => { open(); });
      await flush(20);
      assert.ok(document.querySelector('[role="dialog"][aria-labelledby="add-sheet-title"]'), 'Ctrl+K did not open the add sheet');
    });
  }

  // ---- P47 #11: Recorrentes with one line per recurrence, at both widths -----------------------------------------------
  const RECURRING = (n = 2) => [
    { id: 'r1', description: 'Aluguel inventado', amount: 1500, categoryName: 'HOUSING', frequency: 'MONTHLY', startDate: '2026-01-10', nextRunAt: '2027-01-10', isActive: true },
    { id: 'r2', description: 'Feira inventada', amount: 80, categoryName: 'GROCERIES', frequency: 'WEEKLY', startDate: '2026-01-03', nextRunAt: '2026-12-20', isActive: false, paidByPerson: { id: 'p-ana', name: 'Ana Teste' } },
    ...Array.from({ length: Math.max(0, n - 2) }, (_, i) => ({ id: `rx${i}`, description: `Conta ${i + 1} inventada`, amount: 50 + i, categoryName: 'UTILITIES', frequency: 'MONTHLY', startDate: '2026-01-05', nextRunAt: '2027-01-05', isActive: true })),
  ];
  const recurringRow = (id) => document.querySelector(`[data-recurring="${id}"]`);
  // What is on the screen (the screen-reader-only words "Receita" / "Despesa" by the value are not)
  const seen = (el) => { const copy = el.cloneNode(true); copy.querySelectorAll('.sr-only').forEach((n) => n.remove()); return copy.textContent; };
  for (const wide of [false, true]) {
    const suffix = wide ? ' (computer)' : '';
    as(`P47-11a one line per recurrence: name, signed value and the next date; type, category and frequency only with a tap${suffix}`, async () => {
      w.localStorage.setItem('recurringTransactionsHelpSeen', 'true');
      globalThis.__recurringPayload = RECURRING();
      try {
        await mountTree(() => B.createElement(B.RecurringTransactionsPage), { wide });
        await flush(30);
        const rent = recurringRow('r1');
        assert.ok(rent, 'no line for the recurrence');
        assert.match(rent.textContent, /Aluguel inventado/);
        assert.match(rent.textContent, /−R\$ 1500\.00/);
        assert.match(rent.textContent, /10\/01|01-10/, 'no next date (the stub of the format writes it as ISO)');
        for (const hidden of [/Despesa/, /Moradia/, /Mensal/]) assert.doesNotMatch(seen(rent), hidden, `on the line: ${hidden}`);
        assert.match(rent.textContent, /Despesa: /, 'the screen reader hears the kind by the value');
        assert.match(recurringRow('r2').textContent, /Semanal/, 'a frequency that is not monthly says something the line does not');
        // a paused recurrence says its state (not the verb of the action), and who pays opens with the tap
        assert.match(recurringRow('r2').textContent, /Pausada/);
        assert.doesNotMatch(recurringRow('r2').textContent, /Ana Teste/);
        await click(recurringRow('r2').querySelector('[data-testid="recurring-row-toggle"]'));
        await flush(10);
        assert.match(recurringRow('r2').textContent, /Ana Teste/, 'who pays is not in the detail');
        await click(rent.querySelector('[data-testid="recurring-row-toggle"]'));
        await flush(10);
        for (const shown of [/Despesa/, /Moradia/, /Mensal/]) assert.match(seen(rent), shown, `not after the tap: ${shown}`);
      } finally {
        delete globalThis.__recurringPayload;
      }
    });

    as(`P47-11b guard: 8 recurrences take at most 70 words in the list${suffix}`, async () => {
      w.localStorage.setItem('recurringTransactionsHelpSeen', 'true');
      globalThis.__recurringPayload = RECURRING(8);
      try {
        await mountTree(() => B.createElement(B.RecurringTransactionsPage), { wide });
        await flush(30);
        const list = document.querySelector('[data-testid="recurring-list"]');
        assert.ok(list, 'no list');
        const words = (list.textContent.match(/[\p{L}\d]+/gu) ?? []).length;
        assert.ok(words <= 70, `the list has ${words} words (goal: at most 70)`);
      } finally {
        delete globalThis.__recurringPayload;
      }
    });
  }
}
