// P31 L4: the REAL InstallmentDeleteModal under jsdom (names ID*). Registered by scenarios.mjs. Invented names and amounts.
// The real pt-BR texts are loaded, so a missing key shows up as an undefined text.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { lendDom } from './dom-lend.mjs';

export function registerInstallmentScenarios({ B, w, fake, scenario, flush, all, btn, bodyText, click }) {
  const ptBR = JSON.parse(fs.readFileSync(new URL('../../src/i18n/pt-BR.json', import.meta.url), 'utf8'));
  let current = null;
  async function mount(element) {
    document.body.innerHTML = '<div id="root"></div>';
    globalThis.__toasts = [];
    globalThis.__translations = ptBR;
    const root = B.createRoot(document.getElementById('root'));
    await B.act(async () => { root.render(element); });
    await flush(5);
    current = { root };
  }
  async function unmount() {
    if (!current) return;
    const { root } = current;
    current = null;
    await B.act(async () => { root.unmount(); });
    document.body.innerHTML = '';
    delete globalThis.__translations;
  }
  const as = (name, fn) => scenario(name, async () => { try { await fn(); } finally { await unmount(); } });
  const modal = (over = {}) => B.createElement(B.InstallmentDeleteModal, {
    isOpen: true, onClose: () => {}, onDelete: () => {},
    description: 'Loja Teste', installmentNumber: 2, totalInstallments: 3, amount: 33.33, ...over,
  });

  as('ID1 the dialog says which installment it is about: description, "2/3" and the amount', async () => {
    await mount(modal());
    const text = bodyText();
    assert.match(text, /Loja Teste/);
    assert.match(text, /2\/3/);
    assert.match(text, /R\$ 33\.33/);
    assert.doesNotMatch(text, /Excluir transação\?/);
  });

  as('ID2 three ways out: only this, this and the following, all; each sends its own scope', async () => {
    const calls = [];
    await mount(modal({ onDelete: (scope) => calls.push(scope) }));
    assert.ok(btn(/Excluir apenas esta parcela/), 'only this');
    assert.ok(btn(/Excluir esta e as próximas/), 'this and the following');
    assert.ok(btn(/Excluir todas as parcelas/), 'all');
    await click(btn(/Excluir esta e as próximas/));
    assert.deepEqual(calls, ['following']);
    await mount(modal({ onDelete: (scope) => calls.push(scope) }));
    await click(btn(/Excluir todas as parcelas/));
    await mount(modal({ onDelete: (scope) => calls.push(scope) }));
    await click(btn(/Excluir apenas esta parcela/));
    assert.deepEqual(calls, ['following', 'all', 'one']);
  });

  as('ID3 the first installment has no "this and the following" (it would be "all")', async () => {
    await mount(modal({ installmentNumber: 1 }));
    assert.ok(btn(/Excluir apenas esta parcela/));
    assert.ok(btn(/Excluir todas as parcelas/));
    assert.equal(btn(/Excluir esta e as próximas/), undefined);
    assert.match(bodyText(), /1\/3/);
  });

  as('ID4 the last installment has no "this and the following" (it would be "only this")', async () => {
    await mount(modal({ installmentNumber: 3 }));
    assert.equal(btn(/Excluir esta e as próximas/), undefined);
    assert.ok(btn(/Excluir todas as parcelas/));
  });

  as('ID5 cancelling deletes nothing', async () => {
    const calls = [];
    let closed = 0;
    await mount(modal({ onDelete: (scope) => calls.push(scope), onClose: () => { closed += 1; } }));
    await click(btn(/^Cancelar$/));
    assert.deepEqual(calls, []);
    assert.equal(closed, 1);
  });

  as('ID6 a closed dialog renders nothing', async () => {
    await mount(modal({ isOpen: false }));
    assert.equal(all('button').length, 0);
  });

  as('ID7 the dialog warns how many installments that will be deleted sit in closed invoices, per option', async () => {
    await mount(modal({ closedCounts: { following: 1, all: 2 } }));
    const text = bodyText();
    assert.match(text, /2 parcelas já estão em faturas fechadas/);
    assert.match(text, /1 parcela já está em fatura fechada/);
  });

  as('ID8 no warning when no installment that will be deleted is in a closed invoice', async () => {
    await mount(modal({ closedCounts: { following: 0, all: 0 } }));
    assert.doesNotMatch(bodyText(), /fatura(s)? fechada/);
    await mount(modal());
    assert.doesNotMatch(bodyText(), /fatura(s)? fechada/);
  });

  // ---- the preview line of the form -------------------------------------------------------------------------------
  const note = (over = {}) => B.createElement(B.InstallmentPreviewNote, { total: 100, installments: 3, date: '2026-12-07', closingDay: 3, hasCard: true, ...over });

  as('IP1 "3x de R$ 33,34 + 33,33 + 33,33, primeira na fatura de janeiro" for 100,00 bought on 07/12 on a card closing on the 3rd', async () => {
    await mount(note());
    assert.match(bodyText(), /3x de R\$ 33,34 \+ 33,33 \+ 33,33, primeira na fatura de janeiro/);
  });

  as('IP2 before the closing the first installment stays in the same month', async () => {
    await mount(note({ total: 300, date: '2026-12-02' }));
    assert.match(bodyText(), /3x de R\$ 100,00, primeira na fatura de dezembro/);
  });

  as('IP3 the line follows the fields: another count and another total change what it says', async () => {
    await mount(note({ total: 250.05, installments: 10, date: '2026-12-02' }));
    assert.match(bodyText(), /10x: R\$ 25,05 na primeira e R\$ 25,00 nas outras 9, primeira na fatura de dezembro/);
  });

  as('IP4 one installment, no total or no date: nothing is shown', async () => {
    for (const over of [{ installments: 1 }, { total: 0 }, { date: '' }, { installments: Number.NaN }]) {
      await mount(note(over));
      assert.equal(bodyText().trim(), '', JSON.stringify(over));
    }
  });

  as('IP5 a card without a closing day still names the invoice (calendar month); no card yet leaves only the amounts', async () => {
    await mount(note({ closingDay: null }));
    assert.match(bodyText(), /primeira na fatura de dezembro/);
    await mount(note({ hasCard: false }));
    assert.match(bodyText(), /^3x de R\$ 33,34 \+ 33,33 \+ 33,33$/);
  });

  // ---- the installments field --------------------------------------------------------------------------------------
  as('IF1 the field is labelled "Parcelas" and has no leaked key text ("Parcelas (Nova Transação)") under it', async () => {
    await mount(B.createElement(B.InstallmentsField, { register: () => ({}), errors: {}, disabled: false }));
    const text = bodyText();
    assert.match(text, /Parcelas/);
    assert.doesNotMatch(text, /Nova Transação/);
    assert.doesNotMatch(text, /\(/);
  });

  // ---- P48 04: a card purchase in cash becomes installments, from its edit form -------------------------------------
  // The REAL form (TransactionModal) in edit mode, inside the REAL transactions context. PUT /transactions/:id/installment-plan
  // goes through stubs/api.ts to `fake.people`, so the scenario answers the plan as the server would and reads the bodies.
  if (B.TransactionModal && B.TransactionsProvider && fake && w) {
    const ACCOUNTS = [
      { id: 'acc-main', householdId: 'h1', name: 'Conta Principal', type: 'CHECKING', isActive: true },
      { id: 'acc-card', householdId: 'h1', name: 'Cartão Inventado', type: 'CREDIT', isActive: true, closingDay: 3, dueDay: 10 },
    ];
    const PURCHASE = {
      id: 'compra-04', description: 'Loja Inventada', amount: 300, type: 'EXPENSE', categoryName: 'CLOTHING', category: 'Vestuário',
      accountId: 'acc-card', date: new Date(2026, 11, 7), paid: true,
    };
    const PLAN_URL = '/transactions/compra-04/installment-plan';
    // P48 06: `firstState` is the state of the invoice of installment 1 (January); a paid one comes in paidInvoices
    // P50 14: with the bank installment every row is that amount and the total is N x it (limit 5 cents per installment)
    const planOf = (installments, preview, each) => ({
      ...(each ? { totalBefore: 300, totalAdjustment: (each * installments - 30000) / 100, totalAdjustLimit: (5 * installments) / 100 } : {}),
      transactionId: 'compra-04', preview, installments, installmentId: preview ? null : 'inst:exemplo', total: each ? (each * installments) / 100 : 300,
      paidInvoices: firstState === 'paid' ? [{ month: '2027-01', before: 300, after: 300 / installments, difference: 300 / installments - 300 }] : [],
      rows: Array.from({ length: installments }, (_, i) => ({
        number: i + 1, amount: each ? each / 100 : 300 / installments, date: `${i === 0 ? '2026-12' : `2027-${String(i).padStart(2, '0')}`}-07`,
        invoiceMonth: `2027-${String(i + 1).padStart(2, '0')}`, invoiceState: i === 0 ? firstState : 'open',
      })),
      transactionIds: preview ? [] : Array.from({ length: installments }, (_, i) => (i === 0 ? 'compra-04' : `parcela-${i + 1}`)),
      ...(currentOf && { current: currentOf }),
    });
    let currentOf = null;
    let firstState = 'open';
    let p04 = null;
    // eslint-disable-next-line no-inner-declarations -- helpers of the P48-04 scenarios share the mounted modal
    async function mountEdit(transaction = PURCHASE, { saveError, oldServer, current = null, previewError, invoiceState = 'open' } = {}) {
      currentOf = current;
      firstState = invoiceState;
      document.body.innerHTML = '<div id="root"></div>';
      w.localStorage.clear();
      const restoreDom = lendDom(w);
      globalThis.__translations = ptBR;
      globalThis.__accountsPayload = { accounts: ACCOUNTS, totals: [] };
      globalThis.__toasts = [];
      globalThis.__currentUser = { uid: 'u1' };
      globalThis.__defaultHousehold = 'h1';
      globalThis.__household = { id: 'h1', name: 'Pessoal' };
      globalThis.__categoriesPayload = [];
      globalThis.__updateAnswer = {};
      fake.calls = [];
      fake.people = async (method, url, payload) => {
        if (method === 'PUT' && url === PLAN_URL) {
          if (oldServer) throw B.ApiErrorLogic.toApiError(404, { success: false, error: { code: 'NOT_FOUND', message: 'SERVER_SENTENCE_NEVER_SHOWN' } });
          if (previewError) throw previewError;
          if (!payload.preview && saveError) throw saveError;
          return { status: 200, body: { success: true, data: planOf(payload.installments, payload.preview === true, payload.installmentAmountCents) } };
        }
        if (method === 'GET' && url === `/transactions/${transaction.id}`) return { status: 200, body: { success: true, data: { ...transaction, householdId: 'h1' } } };
        return { status: 200, body: { success: true, data: [] } };
      };
      const qc = new B.QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false } } });
      const root = B.createRoot(document.getElementById('root'));
      await B.act(async () => {
        root.render(B.createElement(B.QueryClientProvider, { client: qc }, B.createElement(B.TransactionsProvider, null,
          B.createElement(B.TransactionModal, { transaction, onClose: () => { p04.closed += 1; } }))));
      });
      p04 = { root, restoreDom, closed: 0 };
      await flush(40);
    }
    // eslint-disable-next-line no-inner-declarations -- helpers of the P48-04 scenarios share the mounted modal
    async function unmountEdit() {
      if (!p04) return;
      const { root, restoreDom } = p04;
      p04 = null;
      await B.act(async () => { root.unmount(); });
      document.body.innerHTML = '';
      delete globalThis.__translations;
      restoreDom();
    }
    const asEdit = (name, fn) => scenario(name, async () => { try { await fn(); } finally { await unmountEdit(); } });
    const planBlock = () => document.querySelector('[data-testid="installment-plan"]');
    const field = () => planBlock()?.querySelector('input[type="number"]') ?? null;
    const planCalls = () => fake.calls.filter((c) => c.kind === 'people' && c.method === 'PUT' && c.url === PLAN_URL).map((c) => c.payload);
    // eslint-disable-next-line no-inner-declarations -- helpers of the P48-04 scenarios share the mounted modal
    async function typeInstallments(value) {
      const setter = Object.getOwnPropertyDescriptor(w.HTMLInputElement.prototype, 'value').set;
      await B.act(async () => {
        setter.call(field(), String(value));
        field().dispatchEvent(new w.Event('input', { bubbles: true }));
        field().dispatchEvent(new w.Event('change', { bubbles: true }));
      });
      await flush(40);
    }
    // eslint-disable-next-line no-inner-declarations -- helpers of the P48-04 scenarios share the mounted modal
    async function save() {
      await B.act(async () => { document.querySelector('form button[type="submit"]').click(); });
      await flush(60);
    }

    asEdit('P48-04a editing a card purchase in cash: the installments field opens, 3 shows the server preview, "Salvar" sends installments 3', async () => {
      await mountEdit();
      assert.ok(planBlock(), 'no installments field in the edit of a card purchase in cash');
      assert.equal(field().disabled, false, 'the field is locked');
      assert.equal(planCalls().length, 0, 'a preview was asked before choosing');
      await typeInstallments(3);
      assert.deepEqual(planCalls(), [{ installments: 3, preview: true }], 'the preview asks the server');
      const preview = document.querySelector('[data-testid="installment-plan-preview"]');
      assert.ok(preview, 'no preview on the screen');
      const lines = [...preview.querySelectorAll('li')].map((li) => li.textContent);
      assert.equal(lines.length, 3);
      assert.match(lines[0], /^1\/3 · R\$ 100\.00 em 07\/12 · fatura de janeiro$/);
      assert.match(lines[2], /^3\/3 · R\$ 100\.00 em 07\/02 · fatura de março$/);
      assert.equal(fake.calls.filter((c) => c.kind === 'update-transaction').length, 0, 'nothing saved before "Salvar"');
      await save();
      assert.equal(fake.calls.filter((c) => c.kind === 'update-transaction').length, 1, 'the rest of the edit goes by PATCH first');
      assert.deepEqual(planCalls().at(-1), { installments: 3 }, 'the save goes to the new route without preview');
      assert.ok(globalThis.__toasts.some((t) => /Compra dividida em 3 parcelas/.test(t.join(' '))), 'no notice of the split');
    });

    // 0.57.1: the field sat behind "Mais opções", with nothing on the screen saying so; now it is in sight in the edit
    const moreOptions = () => document.querySelector('[data-testid="more-options"]');
    const inSight = (el) => !!el && !el.closest('[hidden]');
    asEdit('P48-04d the installments field of a card purchase is in sight in the edit, with "Mais opções" closed', async () => {
      await mountEdit();
      assert.equal(moreOptions().hidden, true, '"Mais opções" opened by itself');
      assert.ok(inSight(field()), 'the installments field is hidden');
      await typeInstallments(2);
      assert.ok(inSight(document.getElementById('installment-plan-amount')), '"Valor de cada parcela" is hidden');
      assert.ok(inSight(document.querySelector('[data-testid="installment-plan-preview"]')), 'the preview is hidden');
      assert.equal(moreOptions().hidden, true, 'choosing the installments opened "Mais opções"');
    });

    asEdit('P48-04e a purchase already in installments shows the field too, without opening "Mais opções"', async () => {
      await mountEdit(PARCEL, { current: CURRENT_3X });
      assert.ok(inSight(field()), 'the installments field is hidden');
      assert.equal(field().value, '3');
      assert.equal(moreOptions().hidden, true, '"Mais opções" opened by itself');
    });

    asEdit('P48-04b the server refuses the save: the reason shows in the field, in sight, and the form stays', async () => {
      const refused = B.ApiErrorLogic.toApiError(409, { success: false, error: { code: 'INSTALLMENT_PLAN_PAID_INVOICE', message: 'SERVER_SENTENCE_NEVER_SHOWN', params: { month: '2026-11', count: 1 } } });
      await mountEdit(PURCHASE, { saveError: refused });
      await typeInstallments(2);
      await save();
      const error = planBlock().querySelector('[data-field-error]');
      assert.ok(error, 'no error in the field');
      assert.match(error.textContent, /A fatura 2026-11 já foi paga/);
      assert.doesNotMatch(document.body.textContent, /SERVER_SENTENCE_NEVER_SHOWN/);
      assert.ok(inSight(error), 'the reason is hidden');
      assert.equal(p04.closed, 0, 'the form closed');
    });

    asEdit('P48-04c no field for a purchase on a bank account or refunded; a server without the route keeps it locked', async () => {
      await mountEdit({ ...PURCHASE, accountId: 'acc-main' });
      assert.equal(planBlock(), null, 'a bank account offers installments');
      await unmountEdit();
      await mountEdit({ ...PURCHASE, type: 'INCOME', isRefund: true });
      assert.equal(planBlock(), null, 'a refund offers it');
      await unmountEdit();
      await mountEdit(PURCHASE, { oldServer: true });
      await typeInstallments(3);
      assert.equal(field().disabled, true, 'an old server (404) leaves the field open');
      assert.equal(document.querySelector('[data-testid="installment-plan-preview"]'), null);
      await save();
      assert.deepEqual(planCalls(), [{ installments: 3, preview: true }], 'the save called the missing route');
    });

    // ---- P48 05: a purchase already in installments becomes in cash or another number, from any installment ----------
    const PARCEL = { ...PURCHASE, amount: 100, date: new Date(2027, 0, 7), installmentId: 'inst:exemplo', installmentNumber: 2, totalInstallments: 3 };
    const CURRENT_3X = {
      installments: 3,
      rows: [1, 2, 3].map((n) => ({ number: n, amount: 100, date: `202${n === 1 ? '6-12' : `7-0${n - 1}`}-07`, invoiceMonth: `2027-0${n}` })),
    };

    asEdit('P48-05a editing installment 2/3: the field shows 3, "1" reads "À vista", the preview says what leaves and comes in, "Salvar" sends installments 1', async () => {
      await mountEdit(PARCEL, { current: CURRENT_3X });
      assert.ok(planBlock(), 'no installments field in the edit of an installment');
      assert.equal(field().value, '3', 'the field does not show the current number');
      assert.equal(planCalls().length, 0, 'a preview was asked before choosing');
      await typeInstallments(1);
      assert.match(planBlock().textContent, /À vista/, '"1" is not shown as "À vista"');
      assert.deepEqual(planCalls(), [{ installments: 1, preview: true }], 'the preview asks the server');
      const preview = document.querySelector('[data-testid="installment-plan-preview"]');
      assert.ok(preview, 'no preview on the screen');
      assert.match(preview.textContent, /Sai: 3 parcelas de R\$ 100\.00; entra: à vista, R\$ 300\.00\./);
      assert.match(preview.textContent, /À vista · R\$ 300\.00 em 07\/12 · fatura de janeiro/);
      assert.equal(fake.calls.filter((c) => c.kind === 'update-transaction').length, 0, 'nothing saved before "Salvar"');
      await save();
      assert.deepEqual(planCalls().at(-1), { installments: 1 }, 'the save goes to the route with installments 1');
      assert.ok(globalThis.__toasts.some((t) => /Compra voltou a ser à vista/.test(t.join(' '))), 'no notice of the change');
    });

    asEdit('P48-05b 3x becomes 5x: "Sai: 3 parcelas de R$ 100,00; entra: 5 parcelas de R$ 60,00"; going back to 3 asks nothing', async () => {
      await mountEdit(PARCEL, { current: CURRENT_3X });
      await typeInstallments(5);
      assert.match(document.querySelector('[data-testid="installment-plan-preview"]').textContent, /Sai: 3 parcelas de R\$ 100\.00; entra: 5 parcelas de R\$ 60\.00\./);
      await typeInstallments(3);
      assert.equal(document.querySelector('[data-testid="installment-plan-preview"]'), null, 'a preview for the current number');
      assert.deepEqual(planCalls(), [{ installments: 5, preview: true }]);
      await save();
      assert.deepEqual(planCalls(), [{ installments: 5, preview: true }], 'the current number went to the route');
    });

    asEdit('P48-05c a refusal of the series (an installment the bank already showed) says which one and why; an older server locks the field back', async () => {
      const linked = B.ApiErrorLogic.toApiError(409, { success: false, error: { code: 'INSTALLMENT_PLAN_INSTALLMENT_BANK_LINE', message: 'SERVER_SENTENCE_NEVER_SHOWN', params: { number: 2, total: 3 } } });
      await mountEdit(PARCEL, { current: CURRENT_3X, previewError: linked });
      await typeInstallments(1);
      assert.match(planBlock().textContent, /O banco já mostrou a parcela 2\/3/);
      assert.doesNotMatch(document.body.textContent, /SERVER_SENTENCE_NEVER_SHOWN/);
      await unmountEdit();
      const older = B.ApiErrorLogic.toApiError(409, { success: false, error: { code: 'INSTALLMENT_PLAN_ALREADY_INSTALLMENTS', message: 'SERVER_SENTENCE_NEVER_SHOWN' } });
      await mountEdit(PARCEL, { previewError: older });
      await typeInstallments(1);
      assert.equal(field().disabled, true, 'a server before ticket 05 leaves the field open');
      assert.equal(field().value, '3', 'the field did not go back to the current number');
    });
    // ---- P48 06: an invoice already paid changes: the warning with the server's numbers and a second confirmation ------
    const submitText = () => document.querySelector('form button[type="submit"]').textContent;
    const updates = () => fake.calls.filter((c) => c.kind === 'update-transaction').length;

    asEdit('P48-06a a paid invoice: the warning says month, before, after and the credit; "Salvar mesmo assim" asks again; the second tap sends acknowledgePaidInvoices', async () => {
      await mountEdit(PURCHASE, { invoiceState: 'paid' });
      await typeInstallments(3);
      const preview = document.querySelector('[data-testid="installment-plan-preview"]');
      assert.ok(preview, 'no preview on the screen');
      assert.match(preview.textContent, /A fatura de janeiro já foi paga\. Com esta mudança ela passa de R\$ 300\.00 para R\$ 100\.00 e fica com R\$ 200\.00 de crédito\./);
      assert.match(submitText(), /Salvar mesmo assim/, 'the button does not say "Salvar mesmo assim"');
      await save();
      assert.equal(updates(), 0, 'the first tap saved the edit');
      assert.deepEqual(planCalls(), [{ installments: 3, preview: true }], 'the first tap called the save route');
      assert.match(submitText(), /Confirmar e salvar/, 'no second confirmation');
      assert.match(planBlock().textContent, /O pagamento da fatura não muda/);
      assert.equal(p04.closed, 0, 'the form closed');
      await save();
      assert.equal(updates(), 1, 'the second tap did not save the edit');
      assert.deepEqual(planCalls().at(-1), { installments: 3, acknowledgePaidInvoices: true }, 'the confirmation did not go in the body');
    });

    asEdit('P48-06b changing the number again after arming asks again; a closed (not paid) invoice only warns: one tap, no field in the body', async () => {
      await mountEdit(PURCHASE, { invoiceState: 'paid' });
      await typeInstallments(3);
      await save();
      assert.match(submitText(), /Confirmar e salvar/);
      await typeInstallments(2);
      assert.match(submitText(), /Salvar mesmo assim/, 'a new plan kept the old confirmation');
      await unmountEdit();
      await mountEdit(PURCHASE, { invoiceState: 'closed' });
      await typeInstallments(3);
      assert.match(document.querySelector('[data-testid="installment-plan-preview"]').textContent, /A fatura de janeiro já fechou e ainda não foi paga/);
      assert.doesNotMatch(submitText(), /mesmo assim|Confirmar/);
      await save();
      assert.equal(updates(), 1);
      assert.deepEqual(planCalls().at(-1), { installments: 3 }, 'a closed invoice sent the confirmation');
    });

    asEdit('P48-06c an open invoice: no warning, one tap, no field in the body', async () => {
      await mountEdit(PURCHASE);
      await typeInstallments(3);
      assert.doesNotMatch(document.querySelector('[data-testid="installment-plan-preview"]').textContent, /já foi paga|já fechou/);
      await save();
      assert.deepEqual(planCalls().at(-1), { installments: 3 });
    });

    // ---- P50 14: "Valor de cada parcela", the installments as the bank charges them ------------------------------------
    // eslint-disable-next-line no-inner-declarations -- helpers of the P48-04 scenarios share the mounted modal
    async function typeEach(digits) {
      const el = document.getElementById('installment-plan-amount');
      assert.ok(el, 'no field "Valor de cada parcela"');
      await B.act(async () => { el.blur(); el.focus(); });
      for (const key of digits) {
        await B.act(async () => {
          el.setRangeText(key, el.selectionStart, el.selectionEnd, 'end');
          el.dispatchEvent(new w.Event('input', { bubbles: true }));
        });
      }
      await flush(40);
    }

    asEdit('P50-14a "Valor de cada parcela": the preview asks with the bank installment and says the total before and after; "Salvar" sends it, one tap', async () => {
      await mountEdit();
      await typeInstallments(3);
      assert.ok(document.getElementById('installment-plan-amount'), 'no field with 3 installments');
      assert.match(planBlock().textContent, /Valor de cada parcela/);
      await typeEach('10001');
      assert.deepEqual(planCalls().at(-1), { installments: 3, preview: true, installmentAmountCents: 10001 });
      const total = document.querySelector('[data-testid="installment-plan-total"]');
      assert.ok(total, 'no total notice');
      assert.match(total.textContent, /300[.,]00 → R\$ 300[.,]03, ajuste de R\$ 0[.,]03 para bater com o banco\./);
      const lines = [...document.querySelectorAll('[data-testid="installment-plan-preview"] li')].map((li) => li.textContent);
      assert.match(lines[2], /^3\/3 · R\$ 100[.,]01 /);
      await save();
      assert.deepEqual(planCalls().at(-1), { installments: 3, installmentAmountCents: 10001 }, 'within the limit: saved at once, no confirmation');
    });

    asEdit('P50-14b a change of the total over 5 cents per installment asks a second time; the second tap sends acknowledgeTotalChange', async () => {
      await mountEdit();
      await typeInstallments(3);
      await typeEach('11000');
      const before = planCalls().length;
      await save();
      assert.equal(planCalls().length, before, 'the first tap saved');
      assert.match(document.body.textContent, /O total da compra muda mais que alguns centavos/);
      await save();
      assert.deepEqual(planCalls().at(-1), { installments: 3, installmentAmountCents: 11000, acknowledgeTotalChange: true });
    });

    asEdit('P50-14c an empty field divides the total as before (no bank installment in the body)', async () => {
      await mountEdit();
      await typeInstallments(2);
      assert.equal(document.getElementById('installment-plan-amount').value, '');
      assert.deepEqual(planCalls().at(-1), { installments: 2, preview: true });
      assert.equal(document.querySelector('[data-testid="installment-plan-total"]'), null);
    });
  }
}
