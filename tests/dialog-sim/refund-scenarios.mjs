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
}
