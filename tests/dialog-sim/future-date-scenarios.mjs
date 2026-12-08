// P33 L2: the REAL full lançamento form (TransactionModal) under jsdom. (1) A date after today leaves "Pago/Recebido"
// unmarked, like the quick sheet; the user can still mark it, and a choice the user made is never undone by a date change.
// (2) With "É estorno" the category list is the expense one (the refund keeps the category of the purchase).
// POST /transactions goes through stubs/api.ts, so the scenarios read the body that was sent. Invented data only.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { lendDom } from './dom-lend.mjs';

export function registerFutureDateScenarios({ B, w, fake, scenario, flush, all, btn, bodyText, click }) {
  const ptBR = JSON.parse(fs.readFileSync(new URL('../../src/i18n/pt-BR.json', import.meta.url), 'utf8'));
  const ACCOUNTS = [
    { id: 'acc-main', householdId: 'h1', name: 'Conta Principal', type: 'CHECKING', isActive: true, availableBalance: 1000, totalBalance: 1000 },
  ];

  const pad = (n) => String(n).padStart(2, '0');
  const dayKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

  let current = null;
  let restoreDom = null;
  async function mount(props = {}) {
    document.body.innerHTML = '<div id="root"></div>';
    w.localStorage.clear();
    restoreDom = lendDom(w);
    globalThis.__translations = ptBR;
    globalThis.__accountsPayload = { accounts: ACCOUNTS, totals: [] };
    globalThis.__toasts = [];
    globalThis.__currentUser = { uid: 'u1' };
    globalThis.__defaultHousehold = 'h1';
    globalThis.__household = { id: 'h1', name: 'Pessoal' };
    globalThis.__categoriesPayload = [];
    fake.calls = [];
    fake.people = async () => ({ status: 200, body: { success: true, data: [] } });
    const qc = new B.QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false } } });
    const root = B.createRoot(document.getElementById('root'));
    await B.act(async () => {
      root.render(B.createElement(B.QueryClientProvider, { client: qc }, B.createElement(B.TransactionsProvider, null,
        B.createElement(B.TransactionModal, {
          transaction: null, onClose: () => {}, defaultAccountId: 'acc-main',
          prefill: { type: 'EXPENSE', amount: 50, description: 'Conta inventada', category: 'GROCERIES', accountId: 'acc-main', ...props },
        }))));
    });
    await flush(40);
    current = { root };
  }
  async function unmount() {
    if (!current) return;
    const { root } = current;
    current = null;
    await B.act(async () => { root.unmount(); });
    document.body.innerHTML = '';
    delete globalThis.__translations;
    restoreDom?.();
    restoreDom = null;
  }
  const as = (name, fn) => scenario(name, async () => { try { await fn(); } finally { await unmount(); } });

  const paidBox = () => {
    const holder = all('div').find((d) => d.querySelector(':scope > input[type="checkbox"]') && /Pago\/Recebido/.test(d.textContent ?? '') && !d.querySelector('form'));
    return holder?.querySelector(':scope > input[type="checkbox"]') ?? null;
  };
  const dateButton = () => all('button').find((b) => /\d{2}\/\d{2}\/\d{4}/.test(b.textContent ?? ''));
  const sent = () => fake.calls.filter((c) => c.kind === 'create-transaction').map((c) => c.payload);

  /** Opens the calendar, goes `months` months ahead (behind when negative), picks `day` and confirms. */
  async function pickDate(months, day) {
    await click(dateButton());
    for (let i = 0; i < Math.abs(months); i += 1) await click(btn(months > 0 ? /^Próximo mês$/ : /^Mês anterior$/));
    const dayButton = all('button').find((b) => (b.textContent ?? '').trim() === String(day) && !b.disabled);
    await click(dayButton);
    await click(btn(/^Confirmar$/));
    await flush(10);
  }
  async function submit() {
    await B.act(async () => { btn(/^Criar$/).click(); });
    await flush(60);
  }
  const checkPaid = async (checked) => { if (paidBox().checked !== checked) await click(paidBox()); };

  as('P33-F1 a new lançamento dated today opens with "Pago/Recebido" marked', async () => {
    await mount();
    assert.ok(paidBox(), 'the paid box is drawn');
    assert.equal(paidBox().checked, true);
  });

  as('P33-F2 picking a date after today unmarks "Pago/Recebido", and the expense is sent pending', async () => {
    await mount();
    await pickDate(1, 15);
    assert.equal(paidBox().checked, false, 'a future date is not paid yet');
    await submit();
    assert.equal(sent().length, 1, 'one request');
    assert.equal(sent()[0].paid, false, 'the server does not take it off the balance');
    assert.ok(sent()[0].date > dayKey(new Date()), 'the date sent is after today');
  });

  as('P33-F3 the user can still mark a future lançamento as paid', async () => {
    await mount();
    await pickDate(1, 15);
    await click(paidBox());
    assert.equal(paidBox().checked, true);
    await submit();
    assert.equal(sent()[0].paid, true);
  });

  as('P33-F4 a past date keeps "Pago/Recebido" marked', async () => {
    await mount();
    await pickDate(-1, 10);
    assert.equal(paidBox().checked, true);
  });

  as('P33-F5 going back to today re-marks it when the user never touched the box', async () => {
    await mount();
    await pickDate(1, 15);
    assert.equal(paidBox().checked, false);
    await click(dateButton());
    await click(btn(/^Usar hoje$/));
    await click(btn(/^Confirmar$/));
    await flush(10);
    assert.equal(paidBox().checked, true);
  });

  as('P33-F6 going back to today does not re-mark it when the user unmarked it', async () => {
    await mount();
    await click(paidBox());
    assert.equal(paidBox().checked, false, 'the user unmarked it');
    await pickDate(1, 15);
    await click(dateButton());
    await click(btn(/^Usar hoje$/));
    await click(btn(/^Confirmar$/));
    await flush(10);
    assert.equal(paidBox().checked, false, 'a choice of the user stays');
  });

  as('P33-F7 a lançamento opened with a future date and no choice of paid opens pending', async () => {
    const later = new Date();
    later.setDate(later.getDate() + 20);
    later.setHours(0, 0, 0, 0);
    await mount({ date: later });
    assert.equal(paidBox().checked, false);
  });

  // ---- the category of a refund ----
  const optionTexts = () => all('button').map((b) => (b.textContent ?? '').trim());
  const openCategoryList = async (triggerRe) => {
    await click(all('button').find((b) => triggerRe.test((b.textContent ?? '').trim())));
    await flush(10);
  };

  as('P33-F8 full form: an income without "É estorno" lists the income categories', async () => {
    await mount({ type: 'INCOME', category: '' });
    await openCategoryList(/^Categoria$/);
    assert.ok(optionTexts().includes('Salário'));
    assert.ok(!optionTexts().includes('Supermercado'));
  });

  as('P33-F9 full form: with "É estorno" marked the category list is the expense one, and the request stays an income refund', async () => {
    await mount({ type: 'INCOME', category: '' });
    await click(document.getElementById('refund-toggle'));
    await openCategoryList(/^Categoria$/);
    assert.ok(optionTexts().includes('Supermercado'), 'the refund offers the expense categories');
    assert.ok(!optionTexts().includes('Salário'), 'and not the income ones');
    await click(all('button').find((b) => (b.textContent ?? '').trim() === 'Supermercado'));
    await submit();
    assert.equal(sent().length, 1);
    assert.equal(sent()[0].type, 'INCOME');
    assert.equal(sent()[0].isRefund, true);
    assert.equal(sent()[0].categoryName, 'GROCERIES', 'the category of the purchase');
  });
}
