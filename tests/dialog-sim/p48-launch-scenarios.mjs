// P48 ticket 07: "Lançar a partir deste" numa recorrência do Fluxo. The REAL Fluxo screen (pages/CashFlow.tsx) with the
// REAL transactions context and form (TransactionModal), served by the answers of the public demo (its cash flow sends
// `launch` on the next occurrence of each recurrence, like the server). POST /transactions goes through stubs/api.ts, so
// the scenarios read the body that was sent. Every value is invented (the demo's, and 212,40 typed here).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { serveDemo } from './demo-guard.mjs';
import { lendDom } from './dom-lend.mjs';

export function registerLaunchFromFlowScenarios({ B, w, fake, scenario, flush, all, click }) {
  const ptBR = JSON.parse(fs.readFileSync(new URL('../../src/i18n/pt-BR.json', import.meta.url), 'utf8'));
  let current = null;
  let restore = null;
  let originalMatchMedia;

  async function mount(wide = false, payroll = false) {
    document.body.innerHTML = '<div id="root"></div>';
    restore = lendDom(w);
    originalMatchMedia = w.matchMedia;
    w.matchMedia = (query) => ({ matches: !wide && /max-width/.test(query), media: query, onchange: null,
      addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {}, dispatchEvent: () => false });
    globalThis.__currentUser = { uid: 'demo-user' };
    globalThis.__defaultHousehold = 'demo-casa';
    globalThis.__translations = ptBR;
    globalThis.__toasts = [];
    globalThis.__toastActions = [];
    fake.calls = [];
    serveDemo(fake, B);
    if (payroll) addPayrollEvents();
    globalThis.__accountsPayload = B.handleDemoRequest({ method: 'get', url: '/accounts', params: { householdId: 'demo-casa' } }, new Date()).body.data;
    const client = new B.QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false } } });
    const root = B.createRoot(document.getElementById('root'));
    await B.act(async () => {
      root.render(B.createElement(B.QueryClientProvider, { client },
        B.createElement(B.MemoryRouter, { initialEntries: ['/app/cash-flow'] },
          B.createElement(B.SelectedMonthProvider, null,
            B.createElement(B.TransactionsProvider, null, B.createElement(B.CashFlowPage))))));
    });
    current = { root };
    await flush(80);
  }
  async function unmount() {
    if (current) { const { root } = current; current = null; await B.act(async () => { root.unmount(); }); }
    document.body.innerHTML = '';
    globalThis.__accountsPayload = undefined;
    globalThis.__translations = undefined;
    fake.createAnswer = undefined;
    fake.createError = undefined;
    if (originalMatchMedia !== undefined) w.matchMedia = originalMatchMedia;
    restore?.();
    restore = null;
  }
  /**
   * P48 08: the demo has no employment, so its Fluxo gets two invented payroll events, as the server sends them: "Férias"
   * (with `launch` of kind payroll) and a benefit paid per business day (never a `launch`).
   */
  const VACATION = { employmentId: 'emp-exemplo', key: 'vacation:vac-exemplo' };
  function addPayrollEvents() {
    const demo = fake.people;
    fake.people = async (method, url, params) => {
      const res = await demo(method, url, params);
      if (method === 'GET' && url.startsWith('/dashboard/cash-flow')) {
        const data = structuredClone(res.body.data);
        const day = data.days[0];
        const accountId = day.events[0].accountId;
        day.events.push(
          { date: day.date, description: 'Férias', amount: 2900, source: 'payroll', certainty: 'estimated', overdue: false, originalDate: day.date,
            sourceId: VACATION.employmentId, accountId, invoiceMonth: null,
            launch: { kind: 'payroll', employmentId: VACATION.employmentId, eventKey: VACATION.key, dueDate: day.date, type: 'INCOME',
              categoryName: 'SALARY', accountId, description: 'Férias', amount: 2900 } },
          { date: day.date, description: 'Vale-refeição', amount: 300, source: 'payroll', certainty: 'estimated', overdue: false, originalDate: day.date,
            sourceId: VACATION.employmentId, accountId, invoiceMonth: null },
        );
        return { status: res.status, body: { ...res.body, data } };
      }
      return res;
    };
  }
  const as = (name, fn) => scenario(name, async () => { try { await fn(); } finally { await unmount(); } });

  const items = () => all('[data-testid="cash-flow-day-item"]');
  const itemsNamed = (name) => items().filter((li) => li.querySelector('button')?.textContent.includes(name));
  const launchButton = (li) => [...li.querySelectorAll('button')].find((b) => /^Lançar a partir deste$/.test((b.textContent ?? '').trim())) ?? null;
  const openItem = async (li) => { await click(li.querySelector('button')); await flush(5); };
  const amountField = () => document.querySelector('form input[inputmode="numeric"]');
  const typeInto = async (el, value) => {
    const setter = Object.getOwnPropertyDescriptor(w.HTMLInputElement.prototype, 'value').set;
    await B.act(async () => {
      setter.call(el, value);
      el.dispatchEvent(new w.Event('input', { bubbles: true }));
    });
    await flush(5);
  };
  const createBtn = () => all('button').find((b) => /^Criar$/.test((b.textContent ?? '').trim()));
  const sent = () => fake.calls.filter((c) => c.kind === 'create-transaction').map((c) => c.payload);
  const toasts = () => (globalThis.__toasts ?? []).map((t) => t.join(' | '));
  const lightDue = () => B.handleDemoRequest({ method: 'get', url: '/dashboard/cash-flow', params: { householdId: 'demo-casa', days: '30' } }, new Date())
    .body.data.days.flatMap((d) => d.events).find((e) => e.description === 'Conta de luz').launch;

  /** Opens "Conta de luz" (its next occurrence) and taps "Lançar a partir deste". */
  async function openLaunch() {
    const light = itemsNamed('Conta de luz')[0];
    assert.ok(light, 'the demo Fluxo has no "Conta de luz"');
    await openItem(light);
    const button = launchButton(light);
    assert.ok(button, 'no "Lançar a partir deste" on the next occurrence of "Conta de luz"');
    await click(button);
    for (let i = 0; i < 20 && !amountField(); i += 1) await flush(20);
    assert.ok(amountField(), 'the form did not open');
  }

  for (const wide of [false, true]) {
    const suffix = wide ? ' (computer)' : '';

    as(`P48-07a the next occurrence of a recurrence shows "Lançar a partir deste"; the invoice and the next month do not${suffix}`, async () => {
      await mount(wide);
      const light = itemsNamed('Conta de luz')[0];
      assert.ok(light, 'no "Conta de luz" in the demo Fluxo');
      assert.equal(launchButton(light), null, 'the button is on the closed line (P47: actions open with the tap)');
      await openItem(light);
      assert.ok(launchButton(light), 'no button on the open item of the next occurrence');
      for (const invoice of itemsNamed('Fatura do cartão')) {
        await openItem(invoice);
        assert.equal(launchButton(invoice), null, 'the invoice shows the button');
      }
      // 60 days: the occurrence of the month after has no `launch`, so no button
      await click(all('[role="radio"]').find((r) => /^60 /.test(r.getAttribute('aria-label') ?? '')));
      await flush(80);
      const both = itemsNamed('Conta de luz');
      assert.ok(both.length >= 2, `expected two "Conta de luz" in 60 days, got ${both.length}`);
      await openItem(both[1]);
      assert.equal(launchButton(both[1]), null, 'the following occurrence shows the button');
    });

    as(`P48-07b tapping it opens the form filled; 212,40 instead of the forecast sends occurrenceOf, and the notice has Desfazer${suffix}`, async () => {
      await mount(wide);
      const launch = lightDue();
      fake.createAnswer = { id: 't-luz', recurringTransactionId: launch.recurringId, plannedAmount: launch.amount,
        linkedRecurring: { id: launch.recurringId, description: 'Conta de luz', differentAccount: false } };
      await openLaunch();
      assert.equal(document.querySelector('input[name="description"]')?.value, 'Conta de luz', 'the description of the recurrence');
      assert.match(amountField().value, /186,40$/, 'the forecast amount');
      await typeInto(amountField(), '21240');
      assert.match(amountField().value, /212,40$/);
      await B.act(async () => { createBtn().click(); });
      await flush(60);
      assert.equal(sent().length, 1, 'one request');
      const body = sent()[0];
      assert.deepEqual(body.occurrenceOf, { recurringId: launch.recurringId, dueDate: launch.dueDate });
      assert.equal(body.amount, 212.4);
      assert.equal(body.description, 'Conta de luz');
      assert.equal(body.categoryName, launch.categoryName);
      assert.equal(body.accountId, launch.accountId);
      assert.deepEqual(toasts(), ['success | Lançamento criado, ligado a Conta de luz (recorrente) | Desfazer']);
      await B.act(async () => { globalThis.__toastActions.at(-1).onClick(); });
      await flush(30);
      assert.deepEqual(fake.calls.filter((c) => c.kind === 'unlink-occurrence').map((c) => c.payload), [{ recurringId: launch.recurringId, transactionId: 't-luz' }]);
    });

    as(`P48-07c a second tap the server refuses (409 RECURRING_OCCURRENCE_MOVED) shows the text of the code, never the server's${suffix}`, async () => {
      await mount(wide);
      fake.createError = B.ApiErrorLogic.toApiError(409, { success: false, error: { code: 'RECURRING_OCCURRENCE_MOVED', message: 'SERVER_SENTENCE_NEVER_SHOWN' } });
      await openLaunch();
      await B.act(async () => { createBtn().click(); });
      await flush(60);
      assert.deepEqual(toasts(), ['error | Essa conta já foi lançada, paga ou pulada. Atualize o Fluxo.']);
    });

    as(`P48-08a "Férias" of the employment shows "Lançar a partir deste"; the benefit does not${suffix}`, async () => {
      await mount(wide, true);
      const vacation = itemsNamed('Férias')[0];
      assert.ok(vacation, 'no "Férias" in the Fluxo');
      await openItem(vacation);
      assert.ok(launchButton(vacation), 'no button on the open "Férias"');
      const benefit = itemsNamed('Vale-refeição')[0];
      assert.ok(benefit, 'no benefit in the Fluxo');
      await openItem(benefit);
      assert.equal(launchButton(benefit), null, 'the benefit shows the button');
    });

    as(`P48-08b the form opens as an income with 2.900,00; saving 2.750,00 sends payrollEvent, the notice has Desfazer${suffix}`, async () => {
      await mount(wide, true);
      fake.createAnswer = { id: 't-ferias', payrollEmploymentId: VACATION.employmentId, payrollEventKey: VACATION.key, plannedAmount: 2900, linkedRecurring: null };
      const vacation = itemsNamed('Férias')[0];
      await openItem(vacation);
      await click(launchButton(vacation));
      for (let i = 0; i < 20 && !amountField(); i += 1) await flush(20);
      assert.ok(amountField(), 'the form did not open');
      assert.equal(document.querySelector('input[name="description"]')?.value, 'Férias');
      assert.match(amountField().value, /2\.?900,00$/, 'the forecast amount');
      await typeInto(amountField(), '275000');
      assert.match(amountField().value, /2\.?750,00$/);
      await B.act(async () => { createBtn().click(); });
      await flush(60);
      assert.equal(sent().length, 1, 'one request');
      const body = sent()[0];
      assert.deepEqual(body.payrollEvent, VACATION);
      assert.equal(body.type, 'INCOME');
      assert.equal(body.amount, 2750);
      assert.equal(body.categoryName, 'SALARY');
      assert.equal(body.occurrenceOf, undefined);
      assert.deepEqual(toasts(), ['success | Lançado. O previsto de Férias saiu do Fluxo. | Desfazer']);
      await B.act(async () => { globalThis.__toastActions.at(-1).onClick(); });
      await flush(30);
      assert.deepEqual(fake.calls.filter((c) => c.kind === 'update-transaction').map((c) => c.payload), [{ id: 't-ferias', payrollEvent: null }]);
    });

    as(`P48-08c a second entry for the same event (409 PAYROLL_EVENT_COVERED) shows the text of the code${suffix}`, async () => {
      await mount(wide, true);
      fake.createError = B.ApiErrorLogic.toApiError(409, { success: false, error: { code: 'PAYROLL_EVENT_COVERED', message: 'SERVER_SENTENCE_NEVER_SHOWN' } });
      const vacation = itemsNamed('Férias')[0];
      await openItem(vacation);
      await click(launchButton(vacation));
      for (let i = 0; i < 20 && !amountField(); i += 1) await flush(20);
      await B.act(async () => { createBtn().click(); });
      await flush(60);
      assert.deepEqual(toasts(), ['error | Esse evento já tem um lançamento. Atualize o Fluxo.']);
    });
  }
}
