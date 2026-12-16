// P47 #20: the Carteira of the demonstration at a phone width and at a computer width (the same list in both: the table
// of the computer gives way to it). "Quanto tenho" shows one number and opens the rest with a tap; "Onde está" and
// "Evolução" are tabs; each type and each asset shows its value once, and the line of an asset is its name and its value
// (variation and return are in the detail of the asset). Drives the REAL Investments page against the demo answers.
import assert from 'node:assert/strict';
import { atWidth, countMoney, serveDemo } from './demo-guard.mjs';
import { lendDom } from './dom-lend.mjs';

export function registerPortfolioScenarios({ B, w, fake, scenario, flush, click }) {
  if (!B.InvestmentsPage) return;
  let current = null;
  let restore = null;
  async function mount() {
    document.body.innerHTML = '<div id="root"></div>';
    restore = lendDom(w);
    w.localStorage.clear();
    globalThis.__currentUser = { uid: 'demo-user' };
    globalThis.__defaultHousehold = 'demo-casa';
    globalThis.__translations = undefined;
    serveDemo(fake, B);
    globalThis.__accountsPayload = B.handleDemoRequest({ method: 'get', url: '/accounts', params: { householdId: 'demo-casa' } }, new Date()).body.data;
    const client = new B.QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
    const root = B.createRoot(document.getElementById('root'));
    await B.act(async () => {
      root.render(B.createElement(B.QueryClientProvider, { client },
        B.createElement(B.MemoryRouter, { initialEntries: ['/app/investments'] },
          B.createElement(B.MoneyRoutes, null,
            B.createElement(B.MoneyRoute, { path: '/app/investments', element: B.createElement(B.InvestmentsPage) }),
            B.createElement(B.MoneyRoute, { path: '/app/investments/:accountId', element: B.createElement(B.InvestmentsPage) }),
            B.createElement(B.MoneyRoute, { path: '/app/investments/:accountId/:positionId', element: B.createElement(B.InvestmentsPage) })))));
    });
    current = root;
    // the portfolio waits for several demo answers: wait until it is drawn (or give up)
    for (let i = 0; i < 20 && !document.querySelector('[data-testid="portfolio-head"]'); i += 1) await flush(60);
  }
  async function unmount() {
    if (current) { const r = current; current = null; await B.act(async () => { r.unmount(); }); }
    document.body.innerHTML = '';
    restore?.();
    restore = null;
  }
  const as = (name, fn) => scenario(name, async () => { try { await fn(); } finally { await unmount(); } });
  const text = () => document.body.textContent ?? '';
  // The table of the computer (shown from 1024 px by CSS, always in the DOM here) compares the assets on purpose: the rule
  // of one value each is about the rest of the screen and the list of the phone
  const outsideTable = () => { const copy = document.body.cloneNode(true); copy.querySelector('[data-testid="portfolio-assets-table"]')?.remove(); return copy.textContent ?? ''; };
  const count = (needle) => outsideTable().split(needle).length - 1;

  for (const wide of [false, true]) {
    const suffix = wide ? ' (computer)' : '';
    as(`P47-20a Carteira: one number in "Quanto tenho", one view at a time, each type and each asset once, no variation on the list${suffix}`, async () => {
      await atWidth(w, wide, async () => {
        await mount();
        assert.ok(document.querySelector('[data-testid="portfolio-head"]'), `no portfolio: ${text().slice(0, 300)} CALLS ${JSON.stringify(fake.calls.map((c) => c.url).slice(-12))}`);
        assert.ok(document.querySelector('[data-testid="portfolio-assets-table"]'), 'the table that compares the assets on the computer is gone');
        for (const value of ['2780.00', '1975.00', '1645.00']) assert.equal(count(value), 1, `${value} shows ${count(value)} times`);
        const phoneList = [...document.querySelectorAll('[data-testid="portfolio-assets"] > div.lg\\:hidden')].map((d) => d.textContent).join(' ');
        assert.ok(phoneList.length > 0, 'no list of the phone');
        assert.doesNotMatch(phoneList, /Variação|Var\.|Rentab\./, 'variation on the list of the phone');
        assert.doesNotMatch(text(), /Lucro total/, 'the rest of "Quanto tenho" is on the front');
        // one view at a time: "Onde está" or "Evolução"
        assert.ok(document.querySelector('[data-testid="portfolio-where"]'), 'no "Onde está"');
        assert.ok(!document.querySelector('[data-testid="portfolio-evolution"]'), '"Evolução" is stacked under "Onde está"');
        assert.ok(countMoney(outsideTable()) <= 6, `Carteira shows ${countMoney(outsideTable())} values of money (goal: at most 6)`);
        await click(document.querySelector('[data-testid="portfolio-head-toggle"]'));
        assert.match(text(), /Lucro total/);
        await click([...document.querySelectorAll('[data-testid="portfolio-view"] button')].find((b) => /Evolução/.test(b.textContent)));
        assert.ok(document.querySelector('[data-testid="portfolio-evolution"]') && !document.querySelector('[data-testid="portfolio-where"]'), 'the tab "Evolução" does not switch');
        // variation and return left the list: the detail of the asset tells them
        await click(document.querySelector('[data-testid="portfolio-assets"] a'));
        for (let i = 0; i < 20 && !/Rentabilidade \(com proventos\)/.test(text()); i += 1) await flush(60);
        assert.ok(document.getElementById('inv-detail-title'), 'the detail of the asset did not open');
        // the block "Na carteira" of the detail tells the variation and the return (and the IR and the rate, when there are)
        assert.match(text(), /Variação \(só preço\)/, 'the variation of the asset is not in its detail');
        assert.match(text(), /Rentabilidade \(com proventos\)/, 'the return of the asset is not in its detail');
      });
    });
  }
}
