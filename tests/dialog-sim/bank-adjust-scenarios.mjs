// P50 06: "O banco mostra diferente". A purchase Prumo already has that the bank shows in installments or with another
// value is an item of the Caixa (`parsed.adjust`). The REAL CaptureCard shows it with its own label and actions; the REAL
// BankAdjustDialog shows what Prumo has and what the bank says, the preview of P48 04 for "Virar parcelada em Nx", and sends
// POST /captures/:id/apply-adjust ({ action: 'apply' } or { action: 'keep' }). Invented data only.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { atWidth, countMoney } from './demo-guard.mjs';
import { lendDom } from './dom-lend.mjs';

export function registerBankAdjustScenarios({ B, w, fake, scenario, flush, click }) {
  if (!B.CaptureCard) return;
  const ptBR = JSON.parse(fs.readFileSync(new URL('../../src/i18n/pt-BR.json', import.meta.url), 'utf8'));
  const PRUMO = { amountCents: 24000, date: '2026-12-08', description: 'Loja Inventada' };
  const item = (adjust, over = {}) => ({
    id: 'cap-ajuste', package: 'open-finance', title: 'Open Finance', text: 'LOJA INVENTADA',
    postedAt: '2026-12-08T15:00:00.000Z', status: 'PENDING', transactionId: null,
    parsed: {
      kind: 'CARD_PURCHASE', type: 'EXPENSE', method: 'CREDIT', amountCents: 24000, installments: 2, installmentAmountCents: 12000,
      description: 'LOJA INVENTADA', merchant: 'LOJA INVENTADA', accountId: 'acc-card', source: 'open-finance', pluggyTransactionId: 'linha-inventada', adjust,
    },
    suggestion: { type: 'EXPENSE', accountId: 'acc-card', categoryName: null, amount: 240, description: 'LOJA INVENTADA', date: '2026-12-08T15:00:00.000Z', cardLast4: null, warning: null, installments: 2, installmentAmount: 120 },
    ...over,
  });
  const inTwo = (over = {}) => item({ transactionId: 'compra-06', kind: 'INSTALLMENTS', installments: 2, prumo: PRUMO, ...over });
  const otherValue = (over = {}) => item({ transactionId: 'compra-07', kind: 'AMOUNT', bankAmountCents: 5370, prumo: { ...PRUMO, amountCents: 5000 }, ...over }, {
    parsed: { kind: 'CARD_PURCHASE', type: 'EXPENSE', method: 'CREDIT', amountCents: 5370, merchant: 'LOJA INVENTADA', accountId: 'acc-card', source: 'open-finance', adjust: { transactionId: 'compra-07', kind: 'AMOUNT', bankAmountCents: 5370, prumo: { ...PRUMO, amountCents: 5000 }, ...over } },
    suggestion: { type: 'EXPENSE', accountId: 'acc-card', categoryName: null, amount: 53.7, description: 'LOJA INVENTADA', date: '2026-12-08T15:00:00.000Z', cardLast4: null, warning: null },
  });
  const PLAN_URL = '/transactions/compra-06/installment-plan';
  const planOf = (paid) => ({
    transactionId: 'compra-06', preview: true, installments: 2, installmentId: null, total: 240, transactionIds: [],
    paidInvoices: paid ? [{ month: '2027-01', before: 240, after: 120, difference: -120 }] : [],
    rows: [
      { number: 1, amount: 120, date: '2026-12-08', invoiceMonth: '2027-01', invoiceState: paid ? 'paid' : 'open' },
      { number: 2, amount: 120, date: '2027-01-08', invoiceMonth: '2027-02', invoiceState: 'open' },
    ],
    current: { installments: 1, rows: [{ number: 1, amount: 240, date: '2026-12-08', invoiceMonth: '2027-01' }] },
  });

  let mounted = null;
  async function mount(element) {
    document.body.innerHTML = '<div id="root"></div>';
    const restoreDom = lendDom(w);
    globalThis.__translations = ptBR;
    globalThis.__toasts = [];
    globalThis.__accountsPayload = { accounts: [{ id: 'acc-card', householdId: 'h1', name: 'Cartão Inventado', type: 'CREDIT', isActive: true }], totals: [] };
    const qc = new B.QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false } } });
    const root = B.createRoot(document.getElementById('root'));
    await B.act(async () => { root.render(B.createElement(B.QueryClientProvider, { client: qc }, element)); });
    mounted = { root, restoreDom };
    await flush(30);
  }
  async function unmount() {
    if (!mounted) return;
    const { root, restoreDom } = mounted;
    mounted = null;
    await B.act(async () => { root.unmount(); });
    document.body.innerHTML = '';
    delete globalThis.__translations;
    delete globalThis.__accountsPayload;
    restoreDom();
  }
  const as = (name, fn) => scenario(name, async () => { try { await fn(); } finally { await unmount(); } });
  const text = () => document.body.textContent ?? '';
  const button = (re) => [...document.querySelectorAll('button')].find((b) => re.test(b.textContent.trim()));
  const sent = () => fake.calls.filter((c) => c.kind === 'apply-adjust');
  const previews = () => fake.calls.filter((c) => c.kind === 'people' && c.method === 'PUT' && c.url === PLAN_URL).map((c) => c.payload);

  async function openDialog(capture, { paid = false } = {}) {
    fake.calls = [];
    fake.people = async (method, url, payload) => {
      if (method === 'PUT' && url === PLAN_URL && payload.preview) {
        const plan = planOf(paid);
        // P50 14: the bank installment makes every row that amount and the total N x it
        const each = payload.installmentAmountCents;
        const data = each
          ? { ...plan, total: (each * 2) / 100, totalBefore: 240, totalAdjustment: (each * 2 - 24000) / 100, totalAdjustLimit: 0.1, rows: plan.rows.map((r) => ({ ...r, amount: each / 100 })) }
          : plan;
        return { status: 200, body: { success: true, data } };
      }
      return { status: 200, body: { success: true, data: [] } };
    };
    fake.applyAdjust = async (url, payload) => ({ data: { capture: { id: 'cap-ajuste', status: payload.action === 'keep' ? 'DISMISSED' : 'CONFIRMED', transactionId: 'compra-06' }, transaction: null } });
    const done = { count: 0 };
    await mount(B.createElement(B.BankAdjustDialog, { item: capture, householdId: 'h1', onClose: () => { done.count += 1; } }));
    return done;
  }

  if (B.BankAdjustDialog) as('P50-06a in cash in Prumo, 2x in the bank: both sides, the preview of P48 04, and "Virar parcelada em 2x" sends apply', async () => {
    const done = await openDialog(inTwo());
    assert.match(text(), /O banco mostra diferente/);
    assert.match(text(), /No Prumo/);
    assert.match(text(), /No banco/);
    assert.deepEqual(previews(), [{ installments: 2, preview: true }], 'the preview of the replan is asked once');
    assert.match(text(), /1\/2 · R\$\s?120[.,]00 em 08\/12 · fatura de janeiro/);
    assert.match(text(), /2\/2 · R\$\s?120[.,]00 em 08\/01 · fatura de fevereiro/);
    await click(button(/^Virar parcelada em 2x$/));
    await flush(20);
    assert.deepEqual(sent().map((c) => [c.url, c.payload]), [['/captures/cap-ajuste/apply-adjust?householdId=h1', { action: 'apply' }]]);
    assert.equal(previews().length, 1, 'the save goes through the capture route, never the plan route');
    assert.equal(done.count, 1, 'the dialog closes');
  });

  if (B.BankAdjustDialog) as('P50-06b a paid invoice that changes: the first touch only warns, the second sends acknowledgePaidInvoices', async () => {
    await openDialog(inTwo(), { paid: true });
    assert.match(text(), /A fatura de janeiro já foi paga/);
    await click(button(/^Virar parcelada em 2x$/));
    await flush(10);
    assert.equal(sent().length, 0, 'nothing is sent on the first touch');
    await click(button(/^Confirmar e salvar$/));
    await flush(20);
    assert.deepEqual(sent().map((c) => c.payload), [{ action: 'apply', acknowledgePaidInvoices: true }]);
  });

  if (B.BankAdjustDialog) as('P50-06c "Deixar como está" sends keep and changes nothing else', async () => {
    const done = await openDialog(inTwo());
    await click(button(/^Deixar como está$/));
    await flush(20);
    assert.deepEqual(sent().map((c) => c.payload), [{ action: 'keep' }]);
    assert.equal(done.count, 1);
  });

  if (B.BankAdjustDialog) as('P50-06d another value: "Usar o valor do banco" sends apply without any plan; a split purchase offers only "Deixar como está"', async () => {
    await openDialog(otherValue());
    assert.equal(previews().length, 0);
    assert.match(text(), /R\$\s?50[.,]00/);
    assert.match(text(), /R\$\s?53[.,]70/);
    await click(button(/^Usar o valor do banco$/));
    await flush(20);
    assert.deepEqual(sent().map((c) => c.payload), [{ action: 'apply' }]);
    await unmount();

    await openDialog(otherValue({ blocked: 'split' }));
    assert.ok(!button(/^Usar o valor do banco$/), 'the bank value is not offered');
    assert.match(text(), /dividida com pessoas/);
    await click(button(/^Deixar como está$/));
    await flush(20);
    assert.deepEqual(sent().map((c) => c.payload), [{ action: 'keep' }]);
  });

  for (const wide of [false, true]) {
    const suffix = wide ? ' (computer)' : '';
    as(`P50-06e the item in the Caixa: "O banco mostra diferente", one number, "Deixar como está" and the fix${suffix}`, async () => {
      await atWidth(w, wide, async () => {
        const calls = [];
        await mount(B.createElement('ul', null, B.createElement(B.CaptureCard, {
          item: inTwo(), accountName: () => 'Cartão Inventado', categoryLabel: () => '', canEdit: true, busy: null,
          onConfirm: () => calls.push('confirm'), onEdit: () => calls.push('edit'), onDismiss: () => calls.push('dismiss'), onRestore: () => calls.push('restore'),
          onAdjust: () => calls.push('adjust'), onKeep: () => calls.push('keep'),
        })));
        assert.equal(countMoney(text()), 1, text().slice(0, 200));
        assert.match(text(), /LOJA INVENTADA/);
        assert.match(text(), /O banco mostra diferente · Cartão Inventado · /);
        assert.ok(!button(/^Lançar$|^Completar$/), 'the item is never confirmed as a new purchase');
        await click(button(/^Virar parcelada em 2x$/));
        await click(button(/^Deixar como está$/));
        assert.deepEqual(calls, ['adjust', 'keep']);
        await click(document.querySelector('[data-testid="capture-toggle"]'));
        assert.match(text(), /No Prumo/);
        assert.match(text(), /R\$\s?240[.,]00 à vista em 08\/12\/2026/);
        assert.ok(!button(/^Editar$/), 'no form for this item');
      });
    });
  }

  if (B.BankAdjustDialog) as('P50-14d the bank charges 2x of 120,01: "No banco 2x de R$ 120,01", the preview asks with it and says the adjusted total; apply sends apply', async () => {
    const done = await openDialog(inTwo({ installmentAmountCents: 12001 }));
    assert.match(text(), /2x de R\$\s?120[.,]01/);
    assert.deepEqual(previews(), [{ installments: 2, preview: true, installmentAmountCents: 12001 }]);
    assert.match(text(), /2\/2 · R\$\s?120[.,]01 em 08\/01/);
    const total = document.querySelector('[data-testid="bank-adjust-total"]');
    assert.ok(total, 'no total notice');
    assert.match(total.textContent, /240[.,]00 → R\$\s?240[.,]02, ajuste de R\$\s?0[.,]02 para bater com o banco/);
    await click(button(/^Virar parcelada em 2x$/));
    await flush(40);
    assert.deepEqual(sent().map((c) => c.payload), [{ action: 'apply' }], 'the server reads the bank installment from the item');
    assert.equal(done.count, 1, 'the dialog closes');
  });

}
