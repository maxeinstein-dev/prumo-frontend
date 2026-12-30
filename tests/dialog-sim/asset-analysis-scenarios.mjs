// Graham e Gordon: the industry in full, what to look at first, the caution, the analysis type and the range of Gordon, on
// the REAL Investments page against the demo answers (invented values).
import assert from 'node:assert/strict';
import { serveDemo } from './demo-guard.mjs';
import { lendDom } from './dom-lend.mjs';

const DETAIL = '/app/investments/demo-corretora/demo-pos-fii';

export function registerAnalysisScenarios({ B, w, fake, scenario, flush, click }) {
  if (!B.InvestmentsPage) return;
  const WAIT = '[data-testid="portfolio-assets"], #inv-detail-title';
  let current = null;
  let restore = null;
  async function mount(path, answer) {
    document.body.innerHTML = '<div id="root"></div>';
    restore = lendDom(w);
    w.localStorage.clear();
    globalThis.__currentUser = { uid: 'demo-user' };
    globalThis.__defaultHousehold = 'demo-casa';
    globalThis.__translations = undefined;
    serveDemo(fake, B);
    const demo = fake.people;
    fake.confirm = async (url) => ({ success: true, data: answer?.(url, 'post') });
    fake.people = async (method, url, params) => {
      const own = answer?.(url, method.toLowerCase());
      return own === undefined ? demo(method, url, params) : { status: 200, body: { success: true, data: own } };
    };
    globalThis.__accountsPayload = B.handleDemoRequest({ method: 'get', url: '/accounts', params: { householdId: 'demo-casa' } }, new Date()).body.data;
    const client = new B.QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
    const root = B.createRoot(document.getElementById('root'));
    await B.act(async () => {
      root.render(B.createElement(B.QueryClientProvider, { client },
        B.createElement(B.MemoryRouter, { initialEntries: [path] },
          B.createElement(B.MoneyRoutes, null,
            B.createElement(B.MoneyRoute, { path: '/app/investments', element: B.createElement(B.InvestmentsPage) }),
            B.createElement(B.MoneyRoute, { path: '/app/investments/:accountId', element: B.createElement(B.InvestmentsPage) }),
            B.createElement(B.MoneyRoute, { path: '/app/investments/:accountId/:positionId', element: B.createElement(B.InvestmentsPage) })))));
    });
    current = root;
    for (let i = 0; i < 20 && !document.querySelector(WAIT); i += 1) await flush(60);
  }
  async function unmount() {
    if (current) { const r = current; current = null; await B.act(async () => { r.unmount(); }); }
    document.body.innerHTML = '';
    restore?.();
    restore = null;
  }
  const as = (name, fn) => scenario(name, async () => { try { await fn(); } finally { await unmount(); } });
  const text = () => document.body.textContent ?? '';
  const block = () => document.querySelector('[data-testid="asset-analysis"]');
  const waitBlock = async () => { for (let i = 0; i < 20 && !block(); i += 1) await flush(60); };

  as('Graham/Gordon: the detail of a FII says the industry, what to look at first and the caution, acronyms on a tap', async () => {
    await mount(DETAIL);
    await waitBlock();
    const b = block();
    assert.ok(b, `no analysis: ${text().slice(0, 200)}`);
    const order = ['Logística (galpões)', 'Olhe primeiro: DY menos IPCA+', 'pontos acima do IPCA+', 'Cuidado', 'Faixa de valor por Gordon'].map((s) => b.textContent.indexOf(s));
    assert.ok(order.every((n, i) => n >= 0 && (i === 0 || n > order[i - 1])), `order ${order}: ${b.textContent}`);
    assert.ok(!b.querySelector('[data-testid="analysis-glossary"]'), 'the acronyms are open');
    await click(b.querySelector('[data-testid="panel-info"]'));
    assert.match(b.querySelector('[data-testid="analysis-glossary"]').textContent, /DY: .*Gordon: /);
    assert.doesNotMatch(b.textContent, /por cota/, 'the range of Gordon is open');
    await click(b.querySelector('[data-testid="gordon"] button'));
    assert.match(b.textContent, /a .* por cota/);
    assert.match(b.textContent, /Retorno exigido de 8% \(IPCA\+ de 6% mais 2 pontos\)/);
  });

  as('Vacancy: a closed line of the FII; a tap opens the number, its quarter and how it is measured', async () => {
    await mount(DETAIL);
    await waitBlock();
    const line = block().querySelector('[data-testid="vacancy"]');
    assert.ok(line, `no vacancy: ${block().textContent}`);
    assert.doesNotMatch(line.textContent, /área vaga/, 'the vacancy is open');
    const button = line.querySelector('button');
    assert.equal(button.getAttribute('aria-expanded'), 'false');
    await click(button);
    assert.equal(button.getAttribute('aria-expanded'), 'true');
    assert.match(line.textContent, /% da área vaga · informe trimestral de /);
    assert.match(line.textContent, /imóvel quase vazio/);
    assert.match(line.textContent, /prontos para renda/);
  });

  as('Graham/Gordon: changing the type sends it; the premises go with the owner of the asset', async () => {
    await mount(DETAIL);
    await waitBlock();
    await click([...block().querySelectorAll('button')].find((x) => /Trocar o tipo/.test(x.textContent)));
    const select = document.getElementById('analysis-type');
    await B.act(async () => {
      Object.getOwnPropertyDescriptor(w.HTMLSelectElement.prototype, 'value').set.call(select, 'FII_CREDIT');
      select.dispatchEvent(new w.Event('change', { bubbles: true }));
    });
    await flush(60);
    const sent = (method, part) => fake.calls.find((c) => String(c.method).toLowerCase() === method && c.url.includes(part));
    assert.ok(sent('patch', '/investments/positions/demo-pos-fii'), JSON.stringify(fake.calls.slice(-3)));
    await click(block().querySelector('[data-testid="gordon"] button'));
    await click([...block().querySelectorAll('button')].find((x) => /Trocar as premissas/.test(x.textContent)));
    assert.equal(document.getElementById('gordon-risk').value, '2');
    await B.act(async () => { block().querySelector('form').dispatchEvent(new w.Event('submit', { bubbles: true, cancelable: true })); });
    await flush(60);
    assert.match(sent('put', '/investments/gordon-premises')?.url ?? '', /owner=/);
  });

  as('Graham/Gordon: the study list says the industry, asks for it when it is missing, and tells the repetition after adding', async () => {
    await mount('/app/investments', (url, method) => {
      const asset = (positionId, ticker, industry) => ({ positionId, accountId: 'demo-corretora', ticker, name: ticker, assetClass: 'REAL_ESTATE_FUND', rating: null, pending: 0, priceCents: 1000, quoteDate: null, industry });
      if (/\/investments\/study/.test(url)) return method === 'post' ? { positionId: 'st-2' } : { ownerUserId: 'u', accounts: [{ id: 'demo-corretora', name: 'Corretora' }], assets: [asset('st-1', 'TEST11', null), asset('st-2', 'GALP11', { name: 'Logística', source: 'CVM' })] };
      if (/\/allocation\/contribution(\?|$)/.test(url)) {
        const fund = { positionId: 'st-1', ticker: 'TEST11', name: 'TEST11', rating: 5, priceCents: 1000, quotas: 1, buyCents: 1000, industry: null };
        return { hasPlan: true, budgetCents: null, amountCents: 0, unplacedCents: 0, classes: [{ assetClass: 'REAL_ESTATE_FUND', plannedPct: 100, beforePct: 0, afterPct: 0, buyCents: 1000, toChoose: false, byRating: true, assets: [fund], roundingLeftoverCents: 0 }] };
      }
      if (/\/allocation\/contributions/.test(url)) return [];
      if (/\/allocation(\?|$)/.test(url)) return { ownerUserId: 'u', targets: [{ assetClass: 'REAL_ESTATE_FUND', percent: 100 }] };
      if (/\/rating-questions/.test(url)) return { classes: [] };
      const id = url.match(/positions\/(st-\d)\/analysis/)?.[1];
      if (!id) return undefined;
      const known = id === 'st-2';
      return { positionId: id, assetClass: 'REAL_ESTATE_FUND', industry: known ? { name: 'Logística', source: 'CVM' } : null, sameIndustry: known ? { held: 1, studied: 3 } : { held: 0, studied: 0 }, type: null, types: ['FII_PROPERTY', 'FII_CREDIT'], focus: [], profitFalling: null, gordon: null, premises: null, ownerUserId: 'u' };
    });
    const button = (re) => [...document.querySelectorAll('button')].find((x) => re.test(x.textContent));
    await click(button(/alocação planejada/));
    for (let i = 0; i < 20 && !button(/estudo/i); i += 1) await flush(60);
    assert.match(text(), /TEST11 · Ramo não informado/, '"Quanto comprar" does not say the industry');
    await click(button(/estudo/i));
    for (let i = 0; i < 20 && !button(/^TEST11/); i += 1) await flush(60);
    assert.match(button(/^GALP11/).textContent, /GALP11 · Logística \(galpões\)/);
    assert.match(button(/^TEST11/).textContent, /TEST11 · Ramo não informado/);
    const input = document.getElementById('study-ticker');
    await B.act(async () => {
      Object.getOwnPropertyDescriptor(w.HTMLInputElement.prototype, 'value').set.call(input, 'GALP11');
      input.dispatchEvent(new w.Event('input', { bubbles: true }));
    });
    await click([...document.querySelectorAll('button[type=submit]')].find((x) => x.closest('form')?.contains(input)));
    for (let i = 0; i < 20 && !/estuda 3 de/.test(text()); i += 1) await flush(60);
    assert.match(text(), /Você já tem 1 e estuda 3 de Logística \(galpões\)\./);
    await click(button(/^TEST11/));
    await waitBlock();
    assert.match(block().textContent, /Escolha o tipo/);
    await click(button(/Informar o ramo/));
    assert.ok(document.getElementById('inv-sector'), 'the sector dialog did not open over the study list');
  });

  as('Graham/Gordon: the list of assets says the industry in full', async () => {
    await mount('/app/investments');
    assert.match(document.querySelector('[data-testid="portfolio-assets"]').textContent, /DEMO11Logística \(galpões\)/);
  });
}
