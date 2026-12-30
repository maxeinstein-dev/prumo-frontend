// P47 #12: the REAL page of Metas at a phone width and at a computer width. Each goal shows one number ("faltam R$ X",
// or the badge "meta batida"); saved, target, percent, deadline and account open with a tap. The contribution of the
// month shows its value once, in the button "Guardar agora R$ X". The card of the reserve shows one value (the kept
// one). Every name and value is invented.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { atWidth, countMoney } from './demo-guard.mjs';
import { lendDom } from './dom-lend.mjs';

export function registerGoalsScenarios({ B, w, fake, scenario, flush, click }) {
  if (!B.SavingsGoalsPage) return;
  const ptBR = JSON.parse(fs.readFileSync(new URL('../../src/i18n/pt-BR.json', import.meta.url), 'utf8'));
  let current = null;
  let restore = null;
  const iso = (days) => { const d = new Date(); d.setDate(d.getDate() + days); return d.toISOString().slice(0, 10); };
  const month = new Date().toISOString().slice(0, 7);
  const GOAL = (over = {}) => ({
    id: 'g1', householdId: 'h1', name: 'Viagem inventada', targetAmount: 8000, currentAmount: 3200, targetDate: iso(200),
    accountId: 'acc-r', kind: 'RESERVE', monthlyContribution: 500, contributionDay: 28,
    thisMonth: { month, status: 'pending', date: null, plannedAmount: 500, contributedAmount: 0 },
    createdAt: '2026-01-01T12:00:00.000Z', updatedAt: '2026-01-01T12:00:00.000Z', ...over,
  });

  async function mount(goals) {
    document.body.innerHTML = '<div id="root"></div>';
    restore = lendDom(w);
    w.localStorage.clear();
    globalThis.__translations = ptBR;
    globalThis.__currentUser = { uid: 'u1' };
    globalThis.__defaultHousehold = 'h1';
    globalThis.__household = { id: 'h1', name: 'Pessoal' };
    globalThis.__accountsPayload = { accounts: [{ id: 'acc-r', householdId: 'h1', name: 'Reserva inventada', type: 'SAVINGS', isActive: true, balance: 5000, availableBalance: 5000, totalBalance: 5000 }], totals: [] };
    globalThis.__savingsGoalsPayload = goals;
    globalThis.__savingsGoalsSummary = { accounts: [{ accountId: 'acc-r', name: 'Reserva inventada', type: 'SAVINGS', balance: 5000, allocated: 3200, free: 1800 }], totalAllocated: 3200 };
    fake.calls = [];
    const client = new B.QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false } } });
    const root = B.createRoot(document.getElementById('root'));
    await B.act(async () => {
      root.render(B.createElement(B.QueryClientProvider, { client }, B.createElement(B.MemoryRouter, { initialEntries: ['/app/goals'] }, B.createElement(B.TransactionsProvider, null, B.createElement(B.SavingsGoalsPage)))));
    });
    current = { root };
    await flush(60);
  }
  async function unmount() {
    if (current) { const { root } = current; current = null; await B.act(async () => { root.unmount(); }); }
    document.body.innerHTML = '';
    delete globalThis.__savingsGoalsPayload;
    delete globalThis.__savingsGoalsSummary;
    delete globalThis.__contributeError;
    delete globalThis.__goalWrites;
    delete globalThis.__translations;
    restore?.();
    restore = null;
  }
  const as = (name, fn) => scenario(name, async () => { try { await fn(); } finally { await unmount(); } });
  const text = () => document.body.textContent ?? '';
  const card = () => document.querySelector('[data-goal="g1"]');
  const count = (needle) => text().split(needle).length - 1;

  for (const wide of [false, true]) {
    const suffix = wide ? ' (computer)' : '';
    as(`P47-12a one number per goal; the contribution of the month shows its value once; deadline and account only with a tap${suffix}`, async () => {
      await atWidth(w, wide, async () => {
        await mount([GOAL()]);
        assert.ok(card(), `no card for the goal: ${text().slice(0, 200)}`);
        assert.match(card().textContent, /[Ff]altam R\$ 4800\.00/);
        assert.equal(count('500.00'), 1, `the value of the contribution shows ${count('500.00')} times`);
        assert.match(text(), /Guardar agora R\$ 500\.00/);
        // the screen reader hears the value too (it is only in the button now)
        assert.match(card().querySelector('[data-testid="goal-this-month"] button').getAttribute('aria-label'), /500\.00/);
        for (const hidden of [/Prazo/, /Conta:/, /concluído/]) assert.doesNotMatch(card().textContent, hidden, `on the front: ${hidden}`);
        await click(card().querySelector('[data-testid="goal-toggle"]'));
        await flush(10);
        for (const shown of [/Prazo/, /Conta/, /concluído/]) assert.match(card().textContent, shown, `not after the tap: ${shown}`);
      });
    });

    as(`P47-12b a reached goal shows the badge, never "faltam R$ 0,00"${suffix}`, async () => {
      await atWidth(w, wide, async () => {
        await mount([GOAL({ currentAmount: 8000, thisMonth: { month, status: 'none', date: null, plannedAmount: 0, contributedAmount: 0 } })]);
        assert.match(card().textContent, /[Mm]eta batida/);
        assert.doesNotMatch(card().textContent, /[Ff]altam/);
      });
    });

    as(`P47-12c the card of the reserve shows the kept value; balance and free open with a tap${suffix}`, async () => {
      await atWidth(w, wide, async () => {
        await mount([GOAL()]);
        const split = document.querySelector('[data-testid="account-split"]');
        assert.ok(split, 'no card of the reserve');
        assert.doesNotMatch(split.textContent, /Saldo da conta|Livre/, 'balance and free on the front');
        await click(split.querySelector('[data-testid="account-split-toggle"]'));
        assert.match(split.textContent, /Saldo da conta/);
      });
    });

    as(`P47-12d the deadline shows on the card only when it is near (under 30 days) or past${suffix}`, async () => {
      await atWidth(w, wide, async () => {
        await mount([GOAL({ targetDate: iso(20) })]);
        assert.match(card().textContent, /20 dias|em 20/, 'a near deadline does not show');
      });
    });

    as(`P47-12e guard: Metas with one goal and a pending contribution shows at most 3 values of money${suffix}`, async () => {
      await atWidth(w, wide, async () => {
        await mount([GOAL()]);
        // the goal (faltam, Guardar agora) and the reserve (kept): three values
        const n = countMoney(document.querySelector('main, #root').textContent);
        assert.ok(n <= 3, `Metas shows ${n} values of money (goal: at most 3)`);
      });
    });

    // P49 ticket 12: "Guardar agora" refused by the server. The toast is the app's text picked by the code, with the
    // maximum from params.max formatted as money; the server's sentence (any, even with another number) never shows.
    as(`P49-12a "Guardar agora" above what is missing shows the maximum from params.max, formatted${suffix}`, async () => {
      await atWidth(w, wide, async () => {
        await mount([GOAL()]);
        globalThis.__toasts = [];
        globalThis.__contributeError = () => B.ApiErrorLogic.toApiError(400, { success: false, error: { code: 'GOAL_CONTRIBUTION_EXCEEDS_TARGET', message: 'This amount would exceed the target. Maximum allowed: 999', params: { max: 23.75 } } });
        await click(card().querySelector('[data-testid="goal-this-month"] button'));
        await flush(20);
        const toasts = globalThis.__toasts.map(([, m]) => m);
        assert.ok(toasts.includes(ptBR.err_GOAL_CONTRIBUTION_EXCEEDS_TARGET?.replace('{max:money}', 'R$ 23,75')), JSON.stringify(toasts));
        assert.ok(!toasts.some((m) => /exceed|999|\{/.test(m)), JSON.stringify(toasts));
      });
    });

    as(`P49-12b "Guardar agora" on a goal the server says has no account shows the app's text${suffix}`, async () => {
      await atWidth(w, wide, async () => {
        await mount([GOAL()]);
        globalThis.__toasts = [];
        globalThis.__contributeError = () => B.ApiErrorLogic.toApiError(400, { success: false, error: { code: 'GOAL_NO_ACCOUNT', message: 'Link the goal to an account before putting money in it' } });
        await click(card().querySelector('[data-testid="goal-this-month"] button'));
        await flush(20);
        const toasts = globalThis.__toasts.map(([, m]) => m);
        assert.ok(ptBR.err_GOAL_NO_ACCOUNT && toasts.includes(ptBR.err_GOAL_NO_ACCOUNT), JSON.stringify(toasts));
      });
    });

    as(`P49-12c the 409 of a month that already has a contribution still asks before keeping more (by status)${suffix}`, async () => {
      await atWidth(w, wide, async () => {
        await mount([GOAL()]);
        globalThis.__toasts = [];
        globalThis.__contributeError = () => B.ApiErrorLogic.toApiError(409, { success: false, error: { code: 'GOAL_CONTRIBUTION_DUPLICATE', message: 'This goal already has a contribution in this month; confirm to add another' } });
        await click(card().querySelector('[data-testid="goal-this-month"] button'));
        await flush(20);
        assert.match(text(), new RegExp(ptBR.goalsDuplicateTitle), 'the question did not open');
        assert.deepEqual(globalThis.__toasts.filter(([kind]) => kind === 'error'), []);
      });
    });

    // Retirement by income (specs/tickets/aposentadoria-aporte-necessario). The numbers come from the server; the typed
    // simulation is computed here and nothing of it is sent.
    const VIEW = (over = {}) => ({
      monthlyIncome: 1000, incomeMonth: '2030-01', incomeToday: 1000, realRatePct: 5, targetAge: 60, monthsLeft: 240, status: 'contribute',
      requiredMonthly: 591.42, previous: { month: '2030-01', requiredMonthly: 580, change: 11.42, direction: 'up', reason: 'nothing_kept', contributed: 0 },
      pace: { months: 6, average: 100, incomeAtDate: 169.09 }, priorityGoal: { id: 'g9', name: 'Reserva inventada' }, ...over,
    });
    const RETIREMENT = (over = {}, view = {}) => GOAL({
      kind: 'RETIREMENT', name: 'Aposentadoria', targetAmount: 240000, currentAmount: 0, accountId: undefined, targetDate: '2050-01-01T00:00:00.000Z',
      monthlyContribution: null, contributionDay: null, thisMonth: { month, status: 'none', date: null, plannedAmount: 0, contributedAmount: 0 },
      retirement: VIEW(view), ...over,
    });
    const setter = () => Object.getOwnPropertyDescriptor(w.HTMLInputElement.prototype, 'value').set;
    const typeInto = async (id, value) => {
      const el = document.getElementById(id);
      assert.ok(el, `no field ${id}`);
      await B.act(async () => { setter().call(el, value); el.dispatchEvent(new w.Event('input', { bubbles: true })); });
      await flush(5);
    };
    const button = (re) => [...document.querySelectorAll('button')].find((b) => re.test(b.textContent.trim()));

    as(`RET-a the card says the contribution in one sentence and what comes first; the rest opens with a tap${suffix}`, async () => {
      await atWidth(w, wide, async () => {
        await mount([RETIREMENT()]);
        assert.match(card().textContent, /Para se aposentar aos 60 com R\$ 1000\.00 por mês, aporte R\$ 591\.42 por mês/);
        assert.match(card().textContent, /Prioridade agora: Reserva inventada/);
        assert.doesNotMatch(card().textContent, /Faltam|Subiu|Simular|240000/);
        assert.ok(countMoney(card().textContent) <= 2);
        await click(card().querySelector('[data-testid="goal-toggle"]'));
        await flush(10);
        for (const shown of [/Patrimônio necessário/, /240000\.00/, /580\.00/, /Subiu R\$ 11\.42: nada aportado desde 01\/2030/, /169\.09/, /5%/, /inflação/, /Simular/]) assert.match(card().textContent, shown);
        assert.doesNotMatch(card().textContent, new RegExp(ptBR.monthlySavingsNeeded), 'the old estimate, which ignores the rate, shows too');
      });
    });

    as(`RET-b the simulation answers while typing and sends nothing${suffix}`, async () => {
      await atWidth(w, wide, async () => {
        await mount([RETIREMENT()]);
        globalThis.__goalWrites = [];
        await click(card().querySelector('[data-testid="goal-toggle"]'));
        await flush(10);
        await typeInto('ret-extra-g1', '10.000,00');
        assert.match(card().textContent, /O aporte cai para R\$ 526\.03 por mês \(R\$ 65\.39 a menos\)/);
        await typeInto('ret-extra-g1', '');
        assert.doesNotMatch(card().textContent, /O aporte cai/);
        await typeInto('ret-monthly-g1', '591,42');
        assert.match(card().textContent, /Renda de R\$ (1000\.00|999\.99) por mês na data/);
        assert.deepEqual(globalThis.__goalWrites, []);
      });
    });

    as(`RET-c the emergency reserve says it comes first while it is not complete${suffix}`, async () => {
      await atWidth(w, wide, async () => {
        await mount([GOAL({ kind: 'EMERGENCY' })]);
        assert.match(card().textContent, /Prioridade: vem antes das outras metas/);
        await unmount();
        await mount([GOAL({ kind: 'EMERGENCY', currentAmount: 8000 })]);
        assert.doesNotMatch(card().textContent, /Prioridade/);
      });
    });

    as(`RET-d the form asks income, month, age and rate; it refuses what is missing and sends no target${suffix}`, async () => {
      await atWidth(w, wide, async () => {
        await mount([GOAL()]);
        globalThis.__goalWrites = [];
        await click(button(new RegExp(ptBR.newGoal)));
        await flush(20);
        await click(button(/^Aposentadoria$/));
        await flush(10);
        for (const gone of ['goal-monthly', 'goal-day', 'goal-due-month']) assert.equal(document.getElementById(gone), null, gone);
        const name = document.querySelector('form input[name="name"]');
        await B.act(async () => { setter().call(name, 'Aposentadoria'); name.dispatchEvent(new w.Event('input', { bubbles: true })); });
        const save = document.querySelector('form button[type="submit"]');
        await B.act(async () => { save.click(); });
        await flush(30);
        assert.match(text(), /Informe a renda por mês/);
        assert.match(text(), /Escolha um mês à frente/);
        assert.deepEqual(globalThis.__goalWrites, []);
        await typeInto('goal-ret-income', '1.000,00');
        await typeInto('goal-ret-month', '2050-01');
        await typeInto('goal-ret-age', '60');
        assert.match(text(), /Patrimônio necessário: R\$ 240000\.00/);
        await B.act(async () => { save.click(); });
        await flush(30);
        assert.equal(globalThis.__goalWrites.length, 1, text().slice(-400));
        const [kind, body] = globalThis.__goalWrites[0];
        assert.equal(kind, 'create');
        assert.deepEqual({ kind: body.kind, monthlyIncome: body.monthlyIncome, realRatePct: body.realRatePct, targetAge: body.targetAge, targetDate: body.targetDate },
          { kind: 'RETIREMENT', monthlyIncome: 1000, realRatePct: 5, targetAge: 60, targetDate: '2050-01-01' });
        assert.ok(!('targetAmount' in body), 'the target is computed by the server');
      });
    });

    as(`RET-e editing keeps the kind, the premises and the date${suffix}`, async () => {
      await atWidth(w, wide, async () => {
        await mount([RETIREMENT({}, { realRatePct: 4.5 })]);
        globalThis.__goalWrites = [];
        await click(card().querySelector(`button[aria-label="${ptBR.moreOptions}"]`));
        await flush(20);
        await click(button(new RegExp(`^${ptBR.edit}$`)));
        await flush(20);
        assert.equal(document.getElementById('goal-ret-month').value, '2050-01');
        assert.equal(document.getElementById('goal-ret-rate').value, '4,5');
        await B.act(async () => { document.querySelector('form button[type="submit"]').click(); });
        await flush(30);
        assert.equal(globalThis.__goalWrites.length, 1);
        const body = globalThis.__goalWrites[0][1];
        assert.deepEqual([body.kind, body.monthlyIncome, body.realRatePct, body.targetAge, body.targetDate], ['RETIREMENT', 1000, 4.5, 60, '2050-01-01']);
        assert.ok(!('targetAmount' in body));
      });
    });
  }
}
