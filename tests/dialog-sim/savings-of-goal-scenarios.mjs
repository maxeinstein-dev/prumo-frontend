// specs/tickets/cofrinho-na-reserva 07 to 09, on the REAL components at a phone and at a computer width: the card of the
// emergency goal says how many months of spending it covers, the savings of the bank are listed with the tap, Ajustes >
// Cofrinhos links one to a goal, and the draft of a move is confirmed as what it is. Invented data only.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { atWidth, countMoney } from './demo-guard.mjs';
import { lendDom } from './dom-lend.mjs';

export function registerSavingsOfGoalScenarios({ B, w, fake, scenario, flush, click }) {
  const ptBR = JSON.parse(fs.readFileSync(new URL('../../src/i18n/pt-BR.json', import.meta.url), 'utf8'));
  const month = new Date().toISOString().slice(0, 7);
  const GOAL = (over = {}) => ({
    id: 'g1', householdId: 'h1', name: 'Reserva inventada', targetAmount: 480, currentAmount: 200, kind: 'EMERGENCY',
    fromPositions: true, positionsCount: 0, valueDate: null, estimated: true, noQuote: false,
    savings: [{ id: 's1', name: 'Cofrinho Verde', balance: 200, date: '2030-03-14', estimated: true }],
    coverage: { months: 2.5, targetMonths: 6, monthlySpending: 80, averageMonths: 2 },
    thisMonth: { month, status: 'none', date: null, plannedAmount: 0, contributedAmount: 0 },
    createdAt: '2026-01-01T12:00:00.000Z', updatedAt: '2026-01-01T12:00:00.000Z', ...over,
  });
  let close = null;
  async function mount(element) {
    document.body.innerHTML = '<div id="root"></div>';
    const restore = lendDom(w);
    w.localStorage.clear();
    globalThis.__translations = ptBR;
    globalThis.__toasts = [];
    globalThis.__currentUser = { uid: 'u1' };
    globalThis.__defaultHousehold = 'h1';
    globalThis.__household = { id: 'h1', name: 'Pessoal' };
    globalThis.__accountsPayload = { accounts: [{ id: 'acc-r', householdId: 'h1', name: 'Conta inventada', type: 'CHECKING', isActive: true, balance: 900, availableBalance: 900, totalBalance: 900 }], totals: [] };
    globalThis.__savingsGoalsSummary = { accounts: [], totalAllocated: 0 };
    fake.calls = [];
    const client = new B.QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false } } });
    const root = B.createRoot(document.getElementById('root'));
    await B.act(async () => { root.render(B.createElement(B.QueryClientProvider, { client }, element)); });
    close = async () => {
      await B.act(async () => { root.unmount(); });
      await flush(30); // on a phone the closed dialog steps the history back; it must not close the next one
      document.body.innerHTML = '';
      for (const key of ['__savingsGoalsPayload', '__savingsGoalsSummary', '__translations', '__accountsPayload']) delete globalThis[key];
      fake.openFinance = undefined;
      restore();
    };
    await flush(60);
  }
  const text = () => document.body.textContent ?? '';
  const button = (re) => [...document.querySelectorAll('button')].find((b) => re.test(b.textContent.trim()));

  for (const wide of [false, true]) {
    const as = (name, fn) => scenario(`${name}${wide ? ' (computer)' : ''}`, async () => {
      try { await atWidth(w, wide, fn); } finally { const c = close; close = null; await c?.(); }
    });
    const goals = async (goal) => {
      globalThis.__savingsGoalsPayload = [goal];
      await mount(B.createElement(B.MemoryRouter, { initialEntries: ['/app/goals'] }, B.createElement(B.TransactionsProvider, null, B.createElement(B.SavingsGoalsPage))));
      return document.querySelector('[data-goal="g1"]');
    };

    as('COF-08a the emergency goal says the months it covers, no money on the front; how, the savings and what is missing with a tap', async () => {
      const card = await goals(GOAL());
      assert.match(card.textContent, /Cobre 2,5 de 6 meses de gasto/);
      assert.equal(countMoney(card.textContent), 0, card.textContent);
      assert.match(card.textContent, /estimado/);
      await click(card.querySelector('[data-testid="goal-toggle"]'));
      await flush(10);
      assert.match(card.textContent, /R\$ 80\.00/);
      assert.match(card.textContent, /2 últimos meses/);
      assert.match(card.textContent, /[Ff]altam R\$ 280\.00/);
      assert.match(card.textContent, /Cofrinho Verde/);
      assert.match(card.textContent, /14\/03\/2030/);
      assert.doesNotMatch(card.textContent, /posições de investimento ligadas \(0\)/);
      assert.equal(card.querySelector('[data-testid="goal-this-month"]'), null, 'it takes nothing by hand');
    });

    as('COF-08b without spending yet, or from an older server, the card stays "faltam R$ X"', async () => {
      const card = await goals(GOAL({ coverage: null, savings: undefined, fromPositions: false, estimated: false }));
      assert.match(card.textContent, /[Ff]altam R\$ 280\.00/);
      assert.doesNotMatch(card.textContent, /Cobre/);
    });

    if (B.OpenFinanceCard) as('COF-07 a savings is linked to a goal: it leaves the account balance and the body carries the goal and the rate', async () => {
      globalThis.__savingsGoalsPayload = [GOAL()];
      const sent = [];
      fake.openFinance = async (method, url, payload) => {
        const key = `${method} ${url.split('?')[0]}`;
        if (key === 'GET /open-finance/links') return { success: true, data: { items: [] } };
        if (method === 'PUT') sent.push(payload);
        return { success: true, data: { savings: [{ id: 's1', name: 'Cofrinho Verde', aliases: [], inPrumo: true, approxCents: 20000, asOf: '2030-02-20', ratePercent: null, goalId: null, goalSince: null, estimatedCents: null, estimatedAt: null }] } };
      };
      await mount(B.createElement(B.OpenFinanceCard, { householdId: 'h1', canEdit: true }));
      const select = document.querySelector('[data-testid="savings-goal"]');
      assert.ok(select, text().slice(0, 300));
      const box = document.querySelector('input[type="checkbox"]');
      assert.equal(box.checked, true);
      await B.act(async () => {
        Object.getOwnPropertyDescriptor(w.HTMLSelectElement.prototype, 'value').set.call(select, 'g1');
        select.dispatchEvent(new w.Event('change', { bubbles: true }));
      });
      const now = document.querySelector('input[type="checkbox"]');
      assert.equal(now.checked, false);
      assert.equal(now.disabled, true);
      await click(button(/^Salvar cofrinhos/));
      await flush(20);
      assert.equal(sent.length, 1);
      assert.equal(sent[0].savings[0].savingsGoalId, 'g1');
      assert.equal(sent[0].savings[0].inPrumo, false);
    });

    as('COF-09b the details of a confirmed move show its account and no empty "Conta de destino"', async () => {
      const transaction = { id: 't1', type: 'TRANSFER', description: 'Guardado em Cofrinho Verde', amount: 50, date: '2030-03-10', paid: true, fromAccountId: 'acc-r', category: 'TRANSFER' };
      await mount(B.createElement(B.MemoryRouter, null, B.createElement(B.TransactionsProvider, null, B.createElement(B.TransactionModal, { transaction, readOnly: true, onClose: () => {} }))));
      assert.match(text(), /Conta de origem/);
      assert.match(text(), /Conta inventada/);
      assert.doesNotMatch(text(), /Conta de destino|Selecione o tipo/);
    });

    for (const [putAway, settled] of [[true, true], [true, false], [false, true], [false, false]]) as(`COF-09c dismissing money ${putAway ? 'put away' : 'taken back'} asks first: ${settled ? 'the balance is already right' : 'it is confirmed instead'}`, async () => {
      let closed = 0;
      const item = {
        id: 'cap-1', package: 'open-finance', title: 'Open Finance', text: 'x', postedAt: '2030-03-10T15:00:00.000Z', status: 'PENDING', transactionId: null,
        parsed: { kind: 'SAVINGS_MOVE', type: putAway ? 'EXPENSE' : 'INCOME', amountCents: 5000, amount: 50, accountId: 'acc-r', source: 'open-finance', savingsId: 's1', savingsName: 'Cofrinho Verde' },
        suggestion: { type: putAway ? 'EXPENSE' : 'INCOME', accountId: 'acc-r', categoryName: null, amount: 50, description: 'x', date: '2030-03-10T15:00:00.000Z', cardLast4: null, warning: null },
      };
      await mount(B.createElement(B.SavingsDismissDialog, { item, householdId: 'h1', onClose: () => { closed += 1; } }));
      assert.match(text(), /Conta inventada/);
      assert.match(text(), /R\$ 900\.00/);
      assert.match(text(), putAway ? /R\$ 50\.00 contaria duas vezes/ : /R\$ 50\.00 sumiria/);
      assert.equal(fake.calls.length, 0, 'nothing is sent before an answer');
      await click(button(settled ? /^Sim, já está certo/ : putAway ? /^Não, tirar do saldo/ : /^Não, somar ao saldo/));
      await flush(10);
      assert.equal(fake.calls.length, 1);
      assert.match(fake.calls[0].url, settled ? /\/captures\/cap-1\/dismiss/ : /\/captures\/cap-1\/confirm-savings/);
      if (settled) assert.deepEqual(fake.calls[0].payload, { balanceSettled: true });
      assert.equal(closed, 1);
    });

    if (B.CaptureCard) as('COF-09 the draft says it was put in the reserve, has no category nor form, and confirms or dismisses', async () => {
      const done = { confirm: 0, dismiss: 0 };
      const item = {
        id: 'cap-1', package: 'open-finance', title: 'Open Finance', text: 'Dinheiro reservado Cofrinho Verde', postedAt: '2030-03-10T15:00:00.000Z', status: 'PENDING', transactionId: null,
        parsed: { kind: 'SAVINGS_MOVE', type: 'EXPENSE', amountCents: 5000, amount: 50, description: 'Guardado em Cofrinho Verde', accountId: 'acc-r', source: 'open-finance', savingsId: 's1', savingsName: 'Cofrinho Verde' },
        suggestion: { type: 'EXPENSE', accountId: 'acc-r', categoryName: null, amount: 50, description: 'Guardado em Cofrinho Verde', date: '2030-03-10T15:00:00.000Z', cardLast4: null, warning: null },
      };
      await mount(B.createElement(B.CaptureCard, {
        item, accountName: () => 'Conta inventada', categoryLabel: () => 'Outras despesas', canEdit: true, busy: null,
        onConfirm: () => {}, onEdit: () => {}, onRestore: () => {}, onDismiss: () => { done.dismiss += 1; }, onConfirmSavings: () => { done.confirm += 1; },
      }));
      assert.match(text(), /Guardado em Cofrinho Verde/);
      assert.match(text(), /Guardado na reserva/);
      await click(document.querySelector('[data-testid="capture-toggle"]'));
      await flush(5);
      assert.match(text(), /Não é gasto/);
      assert.doesNotMatch(text(), /Outras despesas|Despesa/);
      assert.equal(button(/^Editar/), undefined);
      await click(button(/^Confirmar/));
      await click(button(/^Descartar/));
      assert.deepEqual(done, { confirm: 1, dismiss: 1 });
    });
  }
}
