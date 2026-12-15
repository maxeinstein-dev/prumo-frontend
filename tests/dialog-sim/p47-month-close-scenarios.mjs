// P47 #07: the REAL Fechamento page at a phone width and at a computer width, served by the answers of the public demo.
// The paragraph of three sentences is one line; the whole explanation opens with the "i". Every value is invented.
import assert from 'node:assert/strict';
import { atWidth, countMoney, serveDemo } from './demo-guard.mjs';
import { lendDom } from './dom-lend.mjs';

export function registerMonthCloseScenarios({ B, w, fake, scenario, flush, click }) {
  let current = null;
  let restore = null;
  async function mount(page = 'MonthClosePage', path = '/app/month-close') {
    document.body.innerHTML = '<div id="root"></div>';
    restore = lendDom(w);
    globalThis.__currentUser = { uid: 'demo-user' };
    globalThis.__defaultHousehold = 'demo-casa';
    globalThis.__translations = undefined;
    serveDemo(fake, B);
    const client = new B.QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
    const root = B.createRoot(document.getElementById('root'));
    await B.act(async () => {
      root.render(B.createElement(B.QueryClientProvider, { client }, B.createElement(B.MemoryRouter, { initialEntries: [path] }, B.createElement(B.SelectedMonthProvider, null, B.createElement(B[page])))));
    });
    current = { root };
    await flush(60);
  }
  async function unmount() {
    if (current) { const { root } = current; current = null; await B.act(async () => { root.unmount(); }); }
    document.body.innerHTML = '';
    restore?.();
    restore = null;
  }
  const as = (name, fn) => scenario(name, async () => { try { await fn(); } finally { await unmount(); } });
  const text = () => document.body.textContent ?? '';
  const byId = (id) => document.querySelector(`[data-testid="${id}"]`);
  const REST = /Registrar a conferência guarda o resultado/;

  for (const wide of [false, true]) {
    const suffix = wide ? ' (computer)' : '';
    as(`P47-7a the Fechamento of the demo opens with its pending items, one line under the title and the rest in the "i"${suffix}`, async () => {
      await atWidth(w, wide, async () => {
        await mount();
        assert.doesNotMatch(text(), /Não foi possível conferir o mês/, 'the demo did not answer the Fechamento');
        assert.match(text(), /pendência|Tudo conferido/i, `no list of pending items: ${text().slice(0, 200)}`);
        assert.doesNotMatch(text(), REST, 'the whole explanation is on the front');
        const info = byId('page-header-info');
        assert.ok(info, 'no "i" by the title');
        await click(info);
        assert.match(text(), REST, 'the "i" does not open the explanation');
      });
    });

    as(`P47-7b guard: the Fechamento of the demo shows at most 12 values of money${suffix}`, async () => {
      await atWidth(w, wide, async () => {
        await mount();
        const n = countMoney(text());
        assert.ok(n >= 1 && n <= 12, `the Fechamento shows ${n} values of money`);
      });
    });
  
    as(`P47-7c guard: Economias of the demo shows at most 8 values of money${suffix}`, async () => {
      await atWidth(w, wide, async () => {
        await mount('SavingsPage', '/app/savings');
        assert.ok(byId('savings-block-saved'), `the demo did not draw Economias: ${text().slice(0, 200)}`);
        const n = countMoney(text());
        assert.ok(n <= 8, `Economias shows ${n} values of money (goal: at most 8)`);
      });
    });
  }

}
