// P47 #04: the REAL Fluxo screen at a phone width, served by the answers of the public demo (tests/dialog-sim/demo-guard.mjs).
// The six help texts leave the front for the "i"; the situation is one line; "Por dia" and "Por mês" are tabs; a day item
// is one line and shows the balance at the end of the day with a tap. Every value is invented (the demo's).
import assert from 'node:assert/strict';
import { countMoney, serveDemo } from './demo-guard.mjs';
import { lendDom } from './dom-lend.mjs';

const HELP = [
  /usando só o que já se sabe/i, // the description of the screen
  /Conta só o que já se sabe/i, // the note of "Pode gastar"
  /Menor saldo livre até lá/i, // the detail of "Pode gastar"
  /são estimados/i, // the notice of the estimated values
  /Não inclui o gasto do dia a dia/i, // what is not included
  /A fatura conta no mês em que vence/i, // the hint of "Por mês"
];

export function registerCashFlowScenarios({ B, w, fake, scenario, flush, all, click }) {
  let current = null;
  let restore = null;
  let originalMatchMedia;

  async function mount(wide = false) {
    document.body.innerHTML = '<div id="root"></div>';
    restore = lendDom(w);
    originalMatchMedia = w.matchMedia;
    w.matchMedia = (query) => ({ matches: !wide && /max-width/.test(query), media: query, onchange: null,
      addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {}, dispatchEvent: () => false });
    globalThis.__currentUser = { uid: 'demo-user' };
    globalThis.__defaultHousehold = 'demo-casa';
    globalThis.__translations = undefined;
    serveDemo(fake, B);
    const client = new B.QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
    const root = B.createRoot(document.getElementById('root'));
    await B.act(async () => {
      root.render(B.createElement(B.QueryClientProvider, { client },
        B.createElement(B.MemoryRouter, { initialEntries: ['/app/cash-flow'] }, B.createElement(B.SelectedMonthProvider, null, B.createElement(B.CashFlowPage)))));
    });
    current = { root };
    await flush(80);
  }
  async function unmount() {
    if (current) { const { root } = current; current = null; await B.act(async () => { root.unmount(); }); }
    document.body.innerHTML = '';
    if (originalMatchMedia !== undefined) w.matchMedia = originalMatchMedia;
    restore?.();
    restore = null;
  }
  const as = (name, fn) => scenario(name, async () => { try { await fn(); } finally { await unmount(); } });
  const text = () => document.body.textContent ?? '';
  const byId = (id) => document.querySelector(`[data-testid="${id}"]`);

  // P47 #21: the same screen on the computer (768 px and up): every scenario runs at both widths
  for (const wide of [false, true]) {
    const suffix = wide ? ' (computer)' : '';
    as(`P47-4a none of the six help texts is on the front; they open with the "i"${suffix}`, async () => {
      await mount(wide);
      assert.ok(byId('spendable-card'), 'the Fluxo of the demo did not draw "Pode gastar"');
      for (const help of HELP) assert.doesNotMatch(text(), help, `on the front: ${help}`);
      await click(byId('cash-flow-info'));
      const panel = byId('cash-flow-help').textContent;
      for (const help of HELP) assert.match(panel, help, `not in the "i": ${help}`);
    });

    as(`P47-4b one situation line instead of "Menor saldo" and "Primeiro dia negativo"${suffix}`, async () => {
      await mount(wide);
      assert.doesNotMatch(text(), /Menor saldo\b|Primeiro dia negativo/);
      assert.match(byId('cash-flow-situation').textContent, /Nenhum dia negativo|Fica negativo em/);
    });

    as(`P47-4c "Por dia" and "Por mês" are tabs: only one list is mounted at a time${suffix}`, async () => {
      await mount(wide);
      const tabs = all('[role="tab"]');
      assert.deepEqual(tabs.map((t) => t.textContent.trim()), ['Por dia', 'Por mês']);
      assert.equal(byId('cash-flow-months'), null, 'the list of months is mounted before choosing the tab');
      await click(tabs[1]);
      await flush(30);
      assert.ok(byId('cash-flow-months'), 'no list of months after choosing the tab');
      // Inside the tab the list has no title nor fixed help of its own (the tab names it; the help is in the "i")
      assert.doesNotMatch(byId('cash-flow-months').textContent, /Mês a mês|A fatura conta no mês em que vence/);
      assert.equal(byId('cash-flow-days'), null, 'the list of days stays mounted');
    });

    as(`P47-4d a day item is one line; the balance at the end of the day shows with a tap${suffix}`, async () => {
      await mount(wide);
      assert.doesNotMatch(text(), /Saldo no fim do dia/);
      const item = all('[data-testid="cash-flow-day-item"]')[0];
      assert.ok(item, 'no day item');
      await click(item.querySelector('button'));
      assert.match(text(), /Saldo no fim do dia/);
    });

    as(`P47-4e "Simular compra" is still on the screen${suffix}`, async () => {
      await mount(wide);
      assert.ok(byId('spendable-card-simulate'));
    });

    as(`P47-4f guard: Fluxo on the answers of the demo shows at most 15 values of money${suffix}`, async () => {
      await mount(wide);
      const count = countMoney(text());
      assert.ok(count <= 15, `Fluxo shows ${count} values of money (goal: at most 15)`);
    });

    as(`P47-21a today's balance and the balance at the end of the period open with the "i"${suffix}`, async () => {
      await mount(wide);
      await click(byId('cash-flow-info'));
      assert.match(byId('cash-flow-help').textContent, /Saldo de hoje/);
      assert.match(byId('cash-flow-help').textContent, /Saldo em \d{2}\/\d{2}/);
    });
  }
}
