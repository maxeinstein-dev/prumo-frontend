// P33 L1: the manual refund. (1) The transactions context, which the quick sheet and the full form both call through
// addTransaction, sends type INCOME with a refund; before, it sent no type and the server read an expense category as an
// expense and refused. (2) The capture dialog shows "É estorno" when the capture is already a refund.
// Drives the REAL TransactionsProvider and CaptureConfirmModal (bundled by build.mjs); POST /transactions goes through
// stubs/api.ts, so the scenario reads the body that was sent. Invented data only.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { lendDom } from './dom-lend.mjs';

export function registerRefundScenarios({ B, w, fake, scenario, flush, all, btn, click }) {
  const ACCOUNTS = [
    { id: 'acc-main', householdId: 'h1', name: 'Conta Principal', type: 'CHECKING', isActive: true },
    { id: 'acc-card', householdId: 'h1', name: 'Cartão Inventado', type: 'CREDIT', isActive: true },
  ];

  function reset() {
    document.body.innerHTML = '<div id="root"></div>';
    w.localStorage.clear();
    globalThis.__accountsPayload = { accounts: ACCOUNTS, totals: [] };
    globalThis.__toasts = [];
    globalThis.__currentUser = { uid: 'u1' };
    globalThis.__defaultHousehold = 'h1';
    fake.calls = [];
    fake.people = async () => ({ status: 200, body: { success: true, data: [] } });
    return new B.QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false } } });
  }

  // What the two forms hand to the context: the quick sheet spreads the parsed form (type included), the full form builds
  // transactionData with the same fields.
  async function addThroughContext(transaction) {
    const qc = reset();
    const root = B.createRoot(document.getElementById('root'));
    let ctx = null;
    const Probe = () => { ctx = B.useTransactionsContext(); return null; };
    await B.act(async () => {
      root.render(B.createElement(B.QueryClientProvider, { client: qc }, B.createElement(B.TransactionsProvider, null, B.createElement(Probe))));
    });
    await flush(30);
    try {
      await B.act(async () => { await ctx.addTransaction(transaction); });
      await flush(10);
      return fake.calls.filter((c) => c.kind === 'create-transaction').map((c) => c.payload);
    } finally {
      await B.act(async () => { root.unmount(); });
      document.body.innerHTML = '';
    }
  }

  const base = { description: 'Devolução inventada', amount: 50, category: 'GROCERIES', date: new Date(2026, 11, 11), paid: true };

  scenario('P33-R1 "É estorno" on a bank account: the context sends type INCOME with the refund mark', async () => {
    const sent = await addThroughContext({ ...base, type: 'INCOME', accountId: 'acc-main', isRefund: true });
    assert.equal(sent.length, 1, 'one request');
    assert.equal(sent[0].type, 'INCOME');
    assert.equal(sent[0].isRefund, true);
    assert.equal(sent[0].accountId, 'acc-main');
    assert.equal(sent[0].categoryName, 'GROCERIES', 'the refund keeps the category of the purchase');
  });

  scenario('P33-R2 "É estorno" on a card: the context sends type INCOME with the refund mark', async () => {
    const sent = await addThroughContext({ ...base, type: 'INCOME', accountId: 'acc-card', isRefund: true });
    assert.equal(sent.length, 1);
    assert.equal(sent[0].type, 'INCOME');
    assert.equal(sent[0].isRefund, true);
    assert.equal(sent[0].accountId, 'acc-card');
  });

  scenario('P33-R3 a plain expense and a plain income keep going without the refund mark', async () => {
    const [expense] = await addThroughContext({ ...base, type: 'EXPENSE', accountId: 'acc-main' });
    assert.ok(!('isRefund' in expense), 'no refund mark on an expense');
    const [income] = await addThroughContext({ ...base, category: 'SALARY', type: 'INCOME', accountId: 'acc-main' });
    assert.ok(!('isRefund' in income), 'no refund mark on an income');
  });

  scenario('P33-R3b an expense marked as refund is not turned into an income: the server refuses it in Portuguese', async () => {
    const [sent] = await addThroughContext({ ...base, type: 'EXPENSE', accountId: 'acc-main', isRefund: true });
    assert.notEqual(sent.type, 'INCOME', 'type EXPENSE with the refund mark must not become INCOME');
    assert.equal(sent.isRefund, true, 'the mark goes on so the server can refuse it');
  });

  scenario('P33-R3c a refund with no type (what the income sheet hands over) still goes as INCOME', async () => {
    const [sent] = await addThroughContext({ ...base, accountId: 'acc-main', isRefund: true });
    assert.equal(sent.type, 'INCOME');
    assert.equal(sent.isRefund, true);
  });

  // ---- the capture dialog ----
  const capture = (kind, type) => ({
    id: 'cap-p33', package: 'com.nu.production', title: 'Compra estornada', text: 'texto inventado',
    postedAt: '2026-12-07T12:00:00.000Z', status: 'PENDING', transactionId: null,
    parsed: { kind, type, amountCents: 3000, merchant: 'LOJA INVENTADA' },
    suggestion: { type, accountId: 'acc-card', categoryName: 'SHOPPING', amount: 30, description: 'Loja inventada', date: '2026-12-07T12:00:00.000Z', cardLast4: '1234', warning: null },
  });

  async function openCapture(item) {
    const qc = reset();
    // The real pt-BR texts: the refund box reads t.refundToggle (English phase 3), not a fixed string.
    globalThis.__translations = JSON.parse(fs.readFileSync(new URL('../../src/i18n/pt-BR.json', import.meta.url), 'utf8'));
    fake.confirm = async () => ({ data: { capture: { id: item.id, status: 'CONFIRMED', transactionId: 't-1' }, transaction: { id: 't-1' } } });
    const root = B.createRoot(document.getElementById('root'));
    await B.act(async () => {
      root.render(B.createElement(B.QueryClientProvider, { client: qc },
        B.createElement(B.CaptureConfirmModal, { item, householdId: 'h1', onDone: () => {}, onClose: () => {} })));
    });
    await flush(30);
    return async () => { await B.act(async () => { root.unmount(); }); document.body.innerHTML = ''; delete globalThis.__translations; };
  }
  const refundBox = () => document.querySelector('[data-testid="refund-field"] input[type="checkbox"]');

  scenario('P33-R4 a capture that is a refund shows "É estorno", marked and not editable', async () => {
    const cleanup = await openCapture(capture('REFUND', 'INCOME'));
    try {
      assert.match(document.body.textContent ?? '', /É estorno/);
      assert.ok(refundBox(), 'the refund box is drawn');
      assert.equal(refundBox().checked, true);
      assert.equal(refundBox().disabled, true, 'the server decides it from the reading: the box only shows it');
    } finally { await cleanup(); }
  });

  scenario('P33-R5 a card purchase capture does not show "É estorno"', async () => {
    const cleanup = await openCapture(capture('CARD_PURCHASE', 'EXPENSE'));
    try {
      assert.equal(refundBox(), null);
      assert.doesNotMatch(document.body.textContent ?? '', /É estorno/);
    } finally { await cleanup(); }
  });

  scenario('P33-R6 a refund capture the user switched to expense no longer shows "É estorno" (the server then keeps it an expense)', async () => {
    const cleanup = await openCapture(capture('REFUND', 'INCOME'));
    try {
      await click(btn(/^Despesa$/));
      assert.equal(refundBox(), null);
    } finally { await cleanup(); }
  });

  // ---- P33 L2: the category of a refund capture is the one of the purchase (an expense category) ----
  const withCategory = (item, categoryName) => ({ ...item, suggestion: { ...item.suggestion, categoryName } });
  const ptBR = JSON.parse(fs.readFileSync(new URL('../../src/i18n/pt-BR.json', import.meta.url), 'utf8'));
  const optionTexts = () => all('button').map((b) => (b.textContent ?? '').trim());
  const openList = async (shown) => {
    await click(all('button').find((b) => (b.textContent ?? '').trim() === shown));
    await flush(10);
  };
  async function withRealTexts(fn) {
    globalThis.__translations = ptBR;
    const restoreDom = lendDom(w);
    try { await fn(); } finally { delete globalThis.__translations; restoreDom(); }
  }

  scenario('P33-R7 a refund capture lists the expense categories (not the income ones) and keeps the category of the purchase', async () => {
    await withRealTexts(async () => {
      const cleanup = await openCapture(withCategory(capture('REFUND', 'INCOME'), 'GROCERIES'));
      try {
        assert.ok(optionTexts().includes('Supermercado'), 'the category of the purchase is the one shown');
        await openList('Supermercado');
        assert.ok(optionTexts().includes('Transporte') || optionTexts().includes('Compras Online'), 'other expense categories are on offer');
        assert.ok(!optionTexts().includes('Salário'), 'no income category');
      } finally { await cleanup(); }
    });
  });

  scenario('P33-R8 confirming a refund capture sends the income refund in the category of the purchase', async () => {
    await withRealTexts(async () => {
      const cleanup = await openCapture(withCategory(capture('REFUND', 'INCOME'), 'GROCERIES'));
      try {
        await click(btn(/^Confirmar lançamento$/));
        await flush(20);
        const bodies = fake.calls.filter((c) => c.kind === 'confirm').map((c) => c.payload);
        assert.equal(bodies.length, 1);
        assert.equal(bodies[0].type, 'INCOME');
        assert.equal(bodies[0].categoryName, 'GROCERIES');
      } finally { await cleanup(); }
    });
  });

  scenario('P33-R9 a refund capture the user turns into an expense and back keeps its expense category', async () => {
    await withRealTexts(async () => {
      const cleanup = await openCapture(withCategory(capture('REFUND', 'INCOME'), 'GROCERIES'));
      try {
        await click(btn(/^Despesa$/));
        await click(btn(/^Receita$/));
        assert.ok(optionTexts().includes('Supermercado'), 'the category is still the one of the purchase');
      } finally { await cleanup(); }
    });
  });

  // ---- P48 ticket 01: "Estornar" a purchase from the Extrato ----
  // The REAL row sheet (MobileRowActions, actions from rowActions) and the REAL form (TransactionModal) with the prefill the
  // page builds (refundPrefill), inside the REAL transactions context; the detail is the read-only form, whose GET
  // /transactions/:id is answered here. Every value is invented.
  const PURCHASE = {
    id: 'compra-p48', description: 'Loja Inventada', amount: 120, type: 'EXPENSE', categoryName: 'CLOTHING', category: 'Vestuário',
    accountId: 'acc-card', date: new Date(2026, 11, 5), paid: true, refundedAmount: 0, refundableAmount: 120,
  };
  let p48 = null;
  async function mountP48(render) {
    const qc = reset();
    globalThis.__translations = ptBR;
    globalThis.__household = { id: 'h1', name: 'Pessoal' };
    globalThis.__categoriesPayload = [];
    const restoreDom = lendDom(w);
    const root = B.createRoot(document.getElementById('root'));
    const show = async (element) => {
      await B.act(async () => {
        root.render(B.createElement(B.QueryClientProvider, { client: qc }, B.createElement(B.TransactionsProvider, null, element)));
      });
      await flush(40);
    };
    p48 = { root, restoreDom };
    await render(show);
  }
  async function unmountP48() {
    if (!p48) return;
    const { root, restoreDom } = p48;
    p48 = null;
    await B.act(async () => { root.unmount(); });
    document.body.innerHTML = '';
    delete globalThis.__translations;
    restoreDom();
  }
  const asP48 = (name, fn) => scenario(name, async () => { try { await fn(); } finally { await unmountP48(); } });
  const factsOf = (tx) => ({ paid: tx.paid, readOnly: false, canConfirm: false, canSplit: true, canRefund: B.canRefund(tx) });
  const refundAction = () => all('[role="dialog"] button').find((b) => /^Estornar$/.test((b.textContent ?? '').trim())) ?? null;
  const amountInput = () => document.querySelector('form input[inputmode="numeric"]');
  const createdBodies = () => fake.calls.filter((c) => c.kind === 'create-transaction').map((c) => c.payload);

  /**
   * The sheet of the row; tapping "Estornar" (`tapRefund`) opens the form with the prefill the page builds (the page's
   * runRowAction calls refundPrefill the same way). The form is drawn after the tap, never inside its act().
   */
  async function openRefundFromRow(purchase, show) {
    let chosen = null;
    await show(B.createElement(B.MobileRowActions, {
      title: purchase.description, actions: B.rowActions(factsOf(purchase)), confirmLabel: 'Confirmar pagamento',
      onAction: (action) => { if (action === 'refund') chosen = B.refundPrefill(purchase, new Date(2026, 11, 18)); },
      onClose: () => {},
    }));
    return async function tapRefund() {
      await click(refundAction());
      assert.ok(chosen, '"Estornar" built no form');
      await show(B.createElement(B.TransactionModal, { transaction: null, onClose: () => {}, defaultAccountId: null, prefill: chosen }));
      for (let i = 0; i < 20 && !amountInput(); i += 1) await flush(20);
      assert.ok(amountInput(), 'the form did not open');
    };
  }

  asP48('P48-01a "Estornar" on a purchase of 120,00 opens the form as a refund, filled, and saving sends the link', async () => {
    await mountP48(async (show) => {
      const tapRefund = await openRefundFromRow(PURCHASE, show);
      assert.ok(refundAction(), 'no "Estornar" in the actions of a paid purchase');
      await tapRefund();
      assert.equal(refundBox()?.checked, true, '"É estorno" is not ticked');
      assert.match(amountInput().value, /120,00$/, 'the amount of the purchase');
      assert.equal(document.querySelector('input[name="description"]')?.value, 'Estorno: Loja Inventada');
      await B.act(async () => { btn(/^Criar$/).click(); });
      await flush(60);
      const sent = createdBodies();
      assert.equal(sent.length, 1, 'one request');
      assert.equal(sent[0].type, 'INCOME');
      assert.equal(sent[0].isRefund, true);
      assert.equal(sent[0].refundOfTransactionId, 'compra-p48');
      assert.equal(sent[0].accountId, 'acc-card');
      assert.equal(sent[0].categoryName, 'CLOTHING');
      assert.equal(sent[0].amount, 120);
    });
  });

  asP48('P48-01b the amount can be lowered: a partial refund of 40,00 keeps the link', async () => {
    await mountP48(async (show) => {
      const tapRefund = await openRefundFromRow(PURCHASE, show);
      await tapRefund();
      const setter = Object.getOwnPropertyDescriptor(w.HTMLInputElement.prototype, 'value').set;
      await B.act(async () => { setter.call(amountInput(), '4000'); amountInput().dispatchEvent(new w.Event('input', { bubbles: true })); });
      await flush(5);
      await B.act(async () => { btn(/^Criar$/).click(); });
      await flush(60);
      const [body] = createdBodies();
      assert.equal(body.amount, 40);
      assert.equal(body.refundOfTransactionId, 'compra-p48');
    });
  });

  asP48('P48-01c a purchase refunded in full, an income and an old server (no refundableAmount) do not offer "Estornar"', async () => {
    await mountP48(async (show) => {
      for (const tx of [{ ...PURCHASE, refundedAmount: 120, refundableAmount: 0 }, { ...PURCHASE, type: 'INCOME' }, { ...PURCHASE, refundableAmount: undefined }]) {
        await openRefundFromRow(tx, show);
        assert.equal(refundAction(), null, `"Estornar" offered for ${JSON.stringify({ type: tx.type, refundableAmount: tx.refundableAmount })}`);
      }
    });
  });

  /** The detail (the read-only form) of a row; GET /transactions/:id answers `detail`. */
  async function openDetail(show, transaction, detail, handlers) {
    fake.people = async (method, url) => {
      if (method === 'GET' && url === `/transactions/${transaction.id}`) return { status: 200, body: { success: true, data: { id: transaction.id, householdId: 'h1', ...detail } } };
      return { status: 200, body: { success: true, data: [] } };
    };
    await show(B.createElement(B.TransactionModal, { transaction, onClose: () => {}, readOnly: true, ...handlers }));
  }
  const section = () => document.querySelector('[data-testid="refund-link"]');

  asP48('P48-01d the detail of the purchase says "Estornado R$ X de R$ Y", lists the refund and leads to it; "Estornar" opens the rest', async () => {
    await mountP48(async (show) => {
      const opened = [];
      const refunded = [];
      await openDetail(show, { ...PURCHASE, refundedAmount: 40, refundableAmount: 80 },
        { refundedAmount: 40, refundableAmount: 80, refunds: [{ id: 'estorno-p48', amount: 40, date: '2026-12-08', description: 'Estorno: Loja Inventada' }], refundOf: null },
        { onOpenLinked: (id) => opened.push(id), onRefund: (tx) => refunded.push(tx) });
      assert.ok(section(), 'no refund block in the detail');
      assert.match(section().textContent, /Estornado R\$ 40\.00 de R\$ 120\.00/);
      const link = [...section().querySelectorAll('button')].find((b) => /R\$ 40\.00/.test(b.textContent ?? ''));
      assert.ok(link, 'the refund is not listed as a link');
      await click(link);
      assert.deepEqual(opened, ['estorno-p48']);
      const action = [...section().querySelectorAll('button')].find((b) => /^Estornar$/.test((b.textContent ?? '').trim()));
      assert.ok(action, 'no "Estornar" in the detail of a purchase with something left to refund');
      await click(action);
      assert.equal(refunded.length, 1);
      assert.equal(refunded[0].refundableAmount, 80, 'the detail hands over what the server says is left');
    });
  });

  asP48('P48-01e the detail of a refund says "Estorno de: <compra>" and leads to it; a purchase with nothing linked has no block', async () => {
    await mountP48(async (show) => {
      const opened = [];
      await openDetail(show, { id: 'estorno-p48', description: 'Estorno: Loja Inventada', amount: 40, type: 'INCOME', isRefund: true, categoryName: 'CLOTHING', category: 'Vestuário', accountId: 'acc-card', date: new Date(2026, 11, 8), paid: true, refundOfTransactionId: 'compra-p48' },
        { refundedAmount: 0, refundableAmount: 0, refunds: [], refundOf: { id: 'compra-p48', amount: 120, date: '2026-12-05', description: 'Loja Inventada' } },
        { onOpenLinked: (id) => opened.push(id) });
      assert.match(section()?.textContent ?? '', /Estorno de: Loja Inventada/);
      await click(section().querySelector('button'));
      assert.deepEqual(opened, ['compra-p48']);
    });
    await unmountP48();
    await mountP48(async (show) => {
      await openDetail(show, { ...PURCHASE, refundableAmount: 120 }, { refundedAmount: 0, refundableAmount: 120, refunds: [], refundOf: null }, { onOpenLinked: () => {} });
      assert.equal(section(), null, 'an empty block shows (P47: an empty block does not appear)');
    });
  });

  // ---- P48 ticket 02: several refunds, the seal of the row, deleting a refunded purchase, "Desligar da compra" ----
  asP48('P48-02a the second refund opens with what is left: 150,00 of a purchase of 200,00 with 50,00 refunded', async () => {
    await mountP48(async (show) => {
      const tapRefund = await openRefundFromRow({ ...PURCHASE, amount: 200, refundedAmount: 50, refundableAmount: 150 }, show);
      assert.ok(refundAction(), '"Estornar" is still offered while something is left');
      await tapRefund();
      assert.match(amountInput().value, /150,00$/, 'the form opens with what is left to refund');
    });
  });

  asP48('P48-02b the row of a refunded purchase shows the seal and one amount only', async () => {
    await mountP48(async (show) => {
      const Icon = () => null;
      const seal = (refundedAmount, refundableAmount) => B.refundSealText(B.refundSeal({ type: 'EXPENSE', amount: 200, refundedAmount, refundableAmount }));
      const row = (id, s) => ({ id, name: 'Loja Inventada', meta: 'Vestuário', card: true, seal: s || undefined, icon: Icon, amountText: '−R$ 200.00', positive: false, transaction: { ...PURCHASE, id, amount: 200 } });
      const days = [{ dayKey: '2026-12-05', label: 'Sex, 5', totalText: '−R$ 600.00', totalPositive: false, rows: [row('r-parcial', seal(50, 150)), row('r-total', seal(200, 0)), row('r-nada', seal(0, 200))] }];
      await show(B.createElement(B.MemoryRouter, null, B.createElement(B.MobileExtrato, {
        captureBox: null, dueBox: null, searchInput: '', onSearchChange() {}, shortFilter: 'todos', onShortFilterChange() {}, days,
        loading: false, hasMore: false, isLoadingMore: false, onLoadMore() {}, onOpen() {}, onExport() {},
        accountOptions: [], accountId: 'all', onAccountChange() {}, summaryText: '', filters: {},
      })));
      const seals = [...document.querySelectorAll('[data-testid="extrato-refund-seal"]')].map((el) => el.textContent.trim());
      assert.deepEqual(seals, ['estorno parcial', 'estornada'], 'one seal per refunded purchase, none without a refund');
      for (const li of document.querySelectorAll('li')) {
        const amounts = (li.textContent.match(/R\$/g) ?? []).length;
        assert.equal(amounts, 1, `a row shows one amount only: ${li.textContent}`);
      }
    });
  });

  asP48('P48-02c deleting a purchase with 2 refunds asks; each choice is handed over', async () => {
    await mountP48(async (show) => {
      const chosen = [];
      await show(B.createElement(B.RefundsDeleteModal, { count: 2, description: 'Loja Inventada', onChoose: (c) => chosen.push(c), onClose: () => {} }));
      const dialog = document.querySelector('[data-testid="refunds-delete"]');
      assert.ok(dialog, 'no window');
      assert.match(dialog.textContent, /Esta compra tem 2 estornos ligados\./);
      const button = (re) => [...dialog.querySelectorAll('button')].find((b) => re.test(b.textContent ?? ''));
      await click(button(/Apagar também os estornos/));
      await click(button(/Manter os estornos/));
      assert.deepEqual(chosen, ['delete', 'keep']);
    });
    await unmountP48();
    await mountP48(async (show) => {
      await show(B.createElement(B.RefundsDeleteModal, { count: null, description: '', onChoose: () => {}, onClose: () => {} }));
      assert.equal(document.querySelector('[data-testid="refunds-delete"]'), null, 'closed without a count');
    });
  });

  asP48('P48-02d the detail of a linked refund offers "Desligar da compra" and hands over the refund', async () => {
    await mountP48(async (show) => {
      const unlinked = [];
      await openDetail(show, { id: 'estorno-p48', description: 'Estorno: Loja Inventada', amount: 40, type: 'INCOME', isRefund: true, categoryName: 'CLOTHING', category: 'Vestuário', accountId: 'acc-card', date: new Date(2026, 11, 8), paid: true, refundOfTransactionId: 'compra-p48' },
        { refundedAmount: 0, refundableAmount: 0, refunds: [], refundOf: { id: 'compra-p48', amount: 120, date: '2026-12-05', description: 'Loja Inventada' } },
        { onOpenLinked: () => {}, onUnlinkRefund: (id) => unlinked.push(id) });
      const unlink = [...section().querySelectorAll('button')].find((b) => /Desligar da compra/.test(b.textContent ?? ''));
      assert.ok(unlink, 'no "Desligar da compra"');
      await click(unlink);
      assert.deepEqual(unlinked, ['estorno-p48']);
    });
    await unmountP48();
    await mountP48(async (show) => {
      // a purchase never offers it
      await openDetail(show, { ...PURCHASE, refundedAmount: 40, refundableAmount: 80 },
        { refundedAmount: 40, refundableAmount: 80, refunds: [{ id: 'estorno-p48', amount: 40, date: '2026-12-08', description: 'x' }], refundOf: null },
        { onOpenLinked: () => {}, onUnlinkRefund: () => {} });
      assert.doesNotMatch(section()?.textContent ?? '', /Desligar da compra/);
    });
  });

  // ---- P48 ticket 03: the refund of a purchase in installments ----
  const PARCEL = {
    ...PURCHASE, id: 'parcela-p48', description: 'Loja Inventada (2/3)', amount: 100, installmentId: 'inst:p48', installmentNumber: 2,
    totalInstallments: 3, refundedAmount: 0, refundableAmount: 300, purchaseTotal: 300,
  };

  asP48('P48-03a "Estornar" on installment 2/3 of 100,00 opens with 300,00 and the description without "2/3"', async () => {
    await mountP48(async (show) => {
      const tapRefund = await openRefundFromRow(PARCEL, show);
      await tapRefund();
      assert.match(amountInput().value, /300,00$/, 'the whole purchase, not the installment');
      assert.equal(document.querySelector('input[name="description"]')?.value, 'Estorno: Loja Inventada');
      await B.act(async () => { btn(/^Criar$/).click(); });
      await flush(60);
      const [body] = createdBodies();
      assert.equal(body.amount, 300);
      assert.equal(body.refundOfTransactionId, 'parcela-p48', 'the link points at the installment that was tapped');
      assert.equal(body.accountId, 'acc-card');
    });
  });

  asP48('P48-03b the detail of any installment says what was refunded of the whole purchase', async () => {
    await mountP48(async (show) => {
      await openDetail(show, { ...PARCEL, id: 'parcela-3', installmentNumber: 3, refundedAmount: 100, refundableAmount: 200 },
        { refundedAmount: 100, refundableAmount: 200, purchaseTotal: 300, refunds: [{ id: 'estorno-p48', amount: 100, date: '2027-01-10', description: 'Estorno: Loja Inventada' }], refundOf: null },
        { onOpenLinked: () => {}, onRefund: () => {} });
      assert.match(section()?.textContent ?? '', /Estornado R\$ 100\.00 de R\$ 300\.00 \(compra inteira\)/);
    });
  });

  asP48('P48-03c the window that deletes installments warns when the purchase has refunds', async () => {
    await mountP48(async (show) => {
      const props = { isOpen: true, onClose: () => {}, onDelete: () => {}, description: 'Loja Inventada', installmentNumber: 2, totalInstallments: 3, amount: 100 };
      await show(B.createElement(B.InstallmentDeleteModal, { ...props, hasRefunds: true }));
      assert.match(document.body.textContent ?? '', /Esta compra tem estornos ligados/);
      await show(B.createElement(B.InstallmentDeleteModal, { ...props, hasRefunds: false }));
      assert.doesNotMatch(document.body.textContent ?? '', /estornos ligados/);
    });
  });
}
