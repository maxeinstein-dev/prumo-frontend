// P48 ticket 09: previsto × recebido on the REAL job detail (pages/IncomeDetail.tsx), with the job of the demonstration
// and an invented vacation. (a) A vacation covered by an entry shows "Previsto R$ X · recebido R$ Y em DD/MM" and leads to
// the entry; (b) a vacation not covered, close to today, offers "Já recebi": it lists the unlinked incomes of the window and
// links the chosen one (PATCH /transactions/:id with payrollEvent). Both at a phone width and at a computer width.
// Every name and amount is invented.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { atWidth } from './demo-guard.mjs';
import { lendDom } from './dom-lend.mjs';

export function registerReceivedScenarios({ B, w, fake, scenario, flush, click }) {
  if (!B.IncomeDetailPage) return;
  const ptBR = JSON.parse(fs.readFileSync(new URL('../../src/i18n/pt-BR.json', import.meta.url), 'utf8'));
  const two = (n) => String(n).padStart(2, '0');
  const dayOf = (d) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
  const now = new Date();
  const today = dayOf(now);
  const plus = (n) => { const d = new Date(now); d.setDate(d.getDate() + n); return dayOf(d); };
  const world = { today, month: today.slice(0, 7), transactions: [], accounts: [] };
  const PAY = plus(10);
  const GOT = plus(-2);
  let current = null;
  let restore = null;

  async function mount({ received = null, incomes = [] } = {}) {
    document.body.innerHTML = '<div id="root"></div>';
    restore = lendDom(w);
    w.localStorage.clear();
    globalThis.__translations = ptBR;
    globalThis.__currentUser = { uid: 'u1' };
    globalThis.__defaultHousehold = 'h1';
    globalThis.__household = { id: 'h1', name: 'Pessoal', role: 'OWNER' };
    globalThis.__accountsPayload = { accounts: [], totals: [] };
    globalThis.__toasts = [];
    globalThis.__transactionsFor = () => ({ data: incomes, pagination: { nextCursor: null, hasMore: false } });
    const base = B.demoEmployments(world)[0];
    const job = { ...base, accountId: 'acc-salario', vacations: [{ id: 'vac-exemplo', startDate: plus(12), month: null, days: 30, sellDays: 0, note: null, estimated: false, items: [] }] };
    const vacation = { id: 'vac-exemplo', paymentDate: PAY, period: { start: plus(12), end: plus(41), days: 30, estimated: false }, net: 2900, estimated: false, vacation: { warnings: [] }, received };
    const routes = {
      [`/payroll/employments/${job.id}`]: () => job,
      [`/payroll/employments/${job.id}/events`]: () => ({ ...B.demoPayrollEvents(world, undefined, undefined).employments[0], vacations: [vacation] }),
      '/people': () => B.demoPeople(),
    };
    fake.people = async (method, url) => {
      if (method === 'PATCH' && /^\/transactions\//.test(url)) return { status: 200, body: { success: true, data: { id: url.split('/')[2] } } };
      const answer = routes[url];
      if (method === 'GET' && answer !== undefined) return { status: 200, body: { success: true, data: answer() } };
      throw Object.assign(new Error('not found'), { status: 404 });
    };
    fake.calls = [];
    const client = new B.QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false } } });
    const root = B.createRoot(document.getElementById('root'));
    await B.act(async () => {
      root.render(B.createElement(B.QueryClientProvider, { client },
        B.createElement(B.MemoryRouter, { initialEntries: [`/app/income/${job.id}`] },
          B.createElement(B.MoneyRoutes, null, B.createElement(B.MoneyRoute, { path: '/app/income/:employmentId', element: B.createElement(B.IncomeDetailPage) })))));
    });
    current = root;
    await flush(80);
  }
  async function unmount() {
    if (current) { const r = current; current = null; await B.act(async () => { r.unmount(); }); }
    document.body.innerHTML = '';
    delete globalThis.__translations;
    delete globalThis.__transactionsFor;
    restore?.();
    restore = null;
  }
  const as = (name, fn) => scenario(name, async () => { try { await fn(); } finally { await unmount(); } });
  const text = () => document.body.textContent ?? '';
  const fold = (label) => [...document.querySelectorAll('[data-testid="detail-fold"]')].find((b) => b.textContent.includes(label));
  const ddmm = (day) => `${day.slice(8, 10)}/${day.slice(5, 7)}`;

  for (const wide of [false, true]) {
    const suffix = wide ? ' (computer)' : '';
    as(`P48-09a a covered vacation shows forecast × received and leads to the entry${suffix}`, async () => {
      await atWidth(w, wide, async () => {
        await mount({ received: { transactionId: 'tx-ferias', date: GOT, amount: 2750 } });
        const vacations = fold('Férias');
        assert.ok(vacations, 'no section "Férias"');
        await click(vacations);
        const line = document.querySelector('[data-testid="event-received"]');
        assert.ok(line, `no forecast × received line: ${text().slice(0, 400)}`);
        assert.match(line.textContent.replace(/\s/g, ' '), new RegExp(`Previsto R\\$ ?2\\.?900[.,]00 · recebido R\\$ ?2\\.?750[.,]00 em ${ddmm(GOT)}`));
        const link = line.querySelector('a');
        assert.ok(link && link.getAttribute('href').includes(`startDate=${GOT}`), `the line does not lead to the entry: ${link?.getAttribute('href')}`);
        assert.equal(document.querySelector('[data-testid="event-already-received"]'), null, '"Já recebi" on a covered vacation');
      });
    });

    as(`P48-09b "Já recebi" lists the unlinked incomes of the window and links the chosen one${suffix}`, async () => {
      await atWidth(w, wide, async () => {
        const row = (over) => ({ id: 'x', type: 'INCOME', amount: 2750, date: `${GOT}T00:00:00.000Z`, accountId: 'acc-salario', isRefund: false, payrollEventKey: null, recurringTransactionId: null, description: 'Ferias Empresa', ...over });
        await mount({ incomes: [row({ id: 'tx-ferias' }), row({ id: 'tx-salario', description: 'Salario', recurringTransactionId: 'rec-salario' }), row({ id: 'tx-outra', accountId: 'acc-outra', description: 'Outra conta' })] });
        await click(fold('Férias'));
        const button = document.querySelector('[data-testid="event-already-received"]');
        assert.ok(button, `no "Já recebi" on the vacation: ${text().slice(0, 400)}`);
        await click(button);
        await flush(40);
        const options = [...document.querySelectorAll('[data-testid="already-received-option"]')];
        assert.deepEqual(options.map((o) => o.textContent.includes('Ferias Empresa')), [true], `the list is not the unlinked incomes of the account: ${options.map((o) => o.textContent)}`);
        await click(options[0]);
        await flush(40);
        const patch = fake.calls.find((c) => c.method === 'PATCH' && c.url === '/transactions/tx-ferias');
        assert.ok(patch, `no PATCH: ${JSON.stringify(fake.calls.map((c) => [c.method, c.url]))}`);
        assert.deepEqual(patch.payload, { payrollEvent: { employmentId: B.demoEmployments(world)[0].id, key: 'vacation:vac-exemplo' } });
      });
    });
  }
}
