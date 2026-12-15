// P47 #18: the detail of a job opens with the net forecast of the month (one number) and the five sections closed, each
// with a summary line; a section opens with a tap, and its fixed notes are in the "i". Drives the REAL IncomeDetail page
// with the job of the demonstration at a phone width and at a computer width. Every name and amount is invented.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { atWidth } from './demo-guard.mjs';
import { lendDom } from './dom-lend.mjs';

export function registerJobDetailScenarios({ B, w, fake, scenario, flush, click }) {
  if (!B.IncomeDetailPage) return;
  const ptBR = JSON.parse(fs.readFileSync(new URL('../../src/i18n/pt-BR.json', import.meta.url), 'utf8'));
  const now = new Date();
  const two = (n) => String(n).padStart(2, '0');
  const today = `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
  const world = { today, month: today.slice(0, 7), transactions: [], accounts: [] };
  let current = null;
  let restore = null;
  async function mount({ vacationDays = 0 } = {}) {
    document.body.innerHTML = '<div id="root"></div>';
    restore = lendDom(w);
    w.localStorage.clear();
    globalThis.__translations = ptBR;
    globalThis.__currentUser = { uid: 'u1' };
    globalThis.__defaultHousehold = 'h1';
    globalThis.__household = { id: 'h1', name: 'Pessoal', role: 'OWNER' };
    globalThis.__accountsPayload = { accounts: [], totals: [] };
    const job = B.demoEmployments(world)[0];
    const routes = {
      [`/payroll/employments/${job.id}`]: () => job,
      [`/payroll/employments/${job.id}/events`]: () => {
        const events = B.demoPayrollEvents(world, undefined, undefined).employments[0];
        return vacationDays ? { ...events, salary: events.salary.map((x) => ({ ...x, vacationDays })) } : events;
      },
      '/people': () => B.demoPeople(),
    };
    fake.people = async (method, url) => {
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
    restore?.();
    restore = null;
  }
  const as = (name, fn) => scenario(name, async () => { try { await fn(); } finally { await unmount(); } });
  const text = () => document.body.textContent ?? '';
  const fold = (label) => [...document.querySelectorAll('[data-testid="detail-fold"]')].find((b) => b.textContent.includes(label));

  for (const wide of [false, true]) {
    const suffix = wide ? ' (computer)' : '';
    as(`P47-18a the job opens with the net forecast and the sections closed; a section opens with a tap; the notes are in the "i"${suffix}`, async () => {
      await atWidth(w, wide, async () => {
        await mount();
        assert.ok(text().includes('Empresa de exemplo'), `the job is not on the screen: ${text().slice(0, 300)}`);
        assert.match(text(), /Líquido previsto/);
        for (const hidden of [/Dias contados/, /Feriados/, /Previsão pelas regras do cadastro/, /Sempre estimado/, /não tem juros nem correção/]) {
          assert.doesNotMatch(text(), hidden, `on the screen before a tap: ${hidden}`);
        }
        const items = fold('Verbas e benefícios');
        assert.ok(items, 'no closed section "Verbas e benefícios"');
        assert.equal(items.getAttribute('aria-expanded'), 'false');
        await click(items);
        assert.equal(items.getAttribute('aria-expanded'), 'true');
        assert.match(text(), /Dias contados/);
        assert.doesNotMatch(text(), /Sempre estimado/, 'the note of the count is a fixed line');
      });
    });

    as(`P47-18b a net reduced by a vacation says so under the net, in sight${suffix}`, async () => {
      await atWidth(w, wide, async () => {
        await mount({ vacationDays: 10 });
        const net = document.querySelector('[data-testid="job-net"]');
        assert.ok(net, 'no net of the month');
        assert.match(net.textContent, /férias/i, `the reduction is hidden: ${net.textContent}`);
      });
    });
  }
}
