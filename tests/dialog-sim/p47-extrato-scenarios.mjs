// P47 #05: the REAL mobile Extrato under jsdom: search and "Filtros" on one line (the chips, the account and the total
// inside), the total of a day only with two entries or more, the second line of an entry without what the first says.
// Every value is invented.
import assert from 'node:assert/strict';
import fs from 'node:fs';

export function registerExtratoScenarios({ B, scenario, flush, all, click }) {
  let current = null;
  const Icon = () => null;
  const row = (id, name, meta, amountText, card = false) => ({ id, name, meta, card, icon: Icon, amountText, positive: false, transaction: { id, description: name, amount: 1, type: 'EXPENSE', date: new Date() } });
  const DAYS = [
    { dayKey: '2026-12-15', label: 'Hoje', totalText: '−R$ 64.80', totalPositive: false, rows: [row('t1', 'Farmácia', '', '−R$ 64.80')] },
    { dayKey: '2026-12-06', label: 'Dom, 6', totalText: '−R$ 61.80', totalPositive: false, rows: [
      row('t2', 'Streaming de música', 'Assinaturas', '−R$ 21.90', true), row('t3', 'Streaming de vídeo', 'Assinaturas', '−R$ 39.90', true)] },
  ];
  const props = (over = {}) => ({
    captureBox: null, dueBox: null, searchInput: '', onSearchChange() {}, shortFilter: 'todos', onShortFilterChange() {}, days: DAYS,
    loading: false, hasMore: false, isLoadingMore: false, onLoadMore() {}, onOpen() {}, onExport() {},
    accountOptions: [{ id: 'acc-1', name: 'Conta Teste' }, { id: 'acc-2', name: 'Cartão Teste' }], accountId: 'all', onAccountChange() {},
    summaryText: '3 lançamentos · −R$ 126.60', filters: {}, ...over,
  });
  async function mount(element) {
    document.body.innerHTML = '<div id="root"></div>';
    globalThis.__translations = undefined;
    const root = B.createRoot(document.getElementById('root'));
    await B.act(async () => { root.render(B.createElement(B.QueryClientProvider, { client: new B.QueryClient() }, B.createElement(B.MemoryRouter, null, element))); });
    current = { root };
    await flush(20);
  }
  async function unmount() {
    if (current) { const { root } = current; current = null; await B.act(async () => { root.unmount(); }); }
    document.body.innerHTML = '';
  }
  const as = (name, fn) => scenario(name, async () => { try { await fn(); } finally { await unmount(); } });
  const text = () => document.body.textContent ?? '';
  const byId = (id) => document.querySelector(`[data-testid="${id}"]`);

  as('P47-5f the chips, the account and the total of the month stay inside "Filtros" until it opens', async () => {
    await mount(B.createElement(B.MobileExtrato, props()));
    assert.ok(byId('extrato-filters-toggle'), 'no "Filtros" button');
    assert.ok(!all('button').some((b) => /^Despesas$/.test((b.textContent ?? '').trim())), 'the chips are on the front');
    assert.equal(byId('extrato-account-filter'), null, 'the account is on the front');
    assert.equal(byId('extrato-total'), null, 'the total of the month is on the front');
  });

  as('P47-5g a filter on, with "Filtros" closed, shows how many', async () => {
    await mount(B.createElement(B.MobileExtrato, props({ shortFilter: 'despesas', accountId: 'acc-2' })));
    assert.match(byId('extrato-filters-toggle').textContent, /2/);
  });

  as('P47-5h a day with one entry has no total; a day with two keeps it; a card entry has its icon', async () => {
    await mount(B.createElement(B.MobileExtrato, props()));
    assert.doesNotMatch(text(), /−R\$ 64\.80.*−R\$ 64\.80/, 'the one-entry day repeats its value as the total');
    assert.equal(text().split('−R$ 64.80').length - 1, 1);
    assert.match(text(), /−R\$ 61\.80/, 'the two-entry day lost its total');
    assert.equal(all('[data-testid="extrato-card-icon"]').length, 2);
  });


  as('P47-5i "A confirmar" on the phone (compact) is one line per item, without the paragraph', async () => {
    const day = new Date(); day.setDate(day.getDate() - 3);
    globalThis.__currentUser = { uid: 'user-ex' };
    const ptBR = JSON.parse(fs.readFileSync(new URL('../../src/i18n/pt-BR.json', import.meta.url), 'utf8'));
    globalThis.__transactionsFor = () => ({ data: [{ id: 'due-1', description: 'Conta de água', amount: 44.2, type: 'EXPENSE', categoryName: 'UTILITIES',
      date: day.toISOString(), paid: false, accountId: 'acc-1', householdId: 'h1' }], pagination: { nextCursor: null, hasMore: false } });
    try {
      await mount(B.createElement(B.DueToConfirmPanel, { householdId: 'h1', onConfirm() {}, compact: true }));
      globalThis.__translations = ptBR;
      await B.act(async () => { current.root.render(B.createElement(B.QueryClientProvider, { client: new B.QueryClient() }, B.createElement(B.MemoryRouter, null, B.createElement(B.DueToConfirmPanel, { householdId: 'h1', onConfirm() {}, compact: true })))); });
      await flush(20);
      const panel = byId('due-to-confirm');
      assert.ok(panel, 'no panel');
      assert.doesNotMatch(panel.textContent, /Previstos que já deveriam ter acontecido/, 'the paragraph is still there');
      assert.equal(all('[data-testid="due-to-confirm"] li').length, 1);
      assert.match(panel.querySelector('li').textContent, /Conta de água/);
    } finally { globalThis.__transactionsFor = undefined; }
  });

  // ---- P47 #24: "Próximos" inside "Filtros", at both widths -----------------------------------------------------------
  as('P47-24d "Filtros" has "Próximos"; choosing it asks the page for the upcoming entries', async () => {
    const chosen = [];
    const empty = { startDate: null, endDate: null };
    const filters = { dateRange: empty, tempDateRange: empty, onDateRangeChange() {}, onDateRangeApply() {}, typeFilter: 'todos', onTypeFilterChange() {},
      categoryFilter: 'todas', onCategoryFilterChange() {}, paidFilter: 'todos', onPaidFilterChange() {}, t: {}, locale: 'pt-BR', onClearFilters() {}, hasActiveFilters: false };
    await mount(B.createElement(B.MobileExtrato, props({ filters, upcoming: false, onUpcomingChange: (v) => chosen.push(v) })));
    await click(byId('extrato-filters-toggle'));
    const upcoming = all('button').find((b) => b.textContent.trim() === 'Próximos');
    assert.ok(upcoming, 'no "Próximos" inside "Filtros"');
    assert.equal(upcoming.getAttribute('aria-pressed'), 'false');
    await click(upcoming);
    assert.deepEqual(chosen, [true]);
  });

  as('P47-24e the actions of a row start on "Fechar", close with Esc and give the focus back to the row', async () => {
    document.body.innerHTML = '<div id="root"></div>';
    globalThis.__translations = undefined;
    const root = B.createRoot(document.getElementById('root'));
    const render = (open) => root.render(B.createElement('div', null,
      B.createElement('button', { type: 'button', 'data-testid': 'row', onClick: () => render(true) }, 'Farmácia'),
      open ? B.createElement(B.MobileRowActions, { title: 'Farmácia', actions: ['view', 'edit', 'delete'], confirmLabel: 'Confirmar pagamento', onAction() {}, onClose: () => render(false) }) : null));
    await B.act(async () => { render(false); });
    current = { root };
    const rowButton = byId('row');
    rowButton.focus();
    await click(rowButton);
    await flush(5);
    const sheet = document.querySelector('[role="dialog"]');
    assert.ok(sheet, 'the actions did not open');
    assert.match(document.activeElement?.getAttribute('aria-label') ?? '', /Fechar/i, `the focus does not start on "Fechar" (${document.activeElement?.tagName})`);
    await B.act(async () => { document.defaultView.dispatchEvent(new document.defaultView.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); });
    await flush(5);
    assert.equal(document.querySelector('[role="dialog"]'), null, 'Esc did not close the actions');
    assert.ok(document.activeElement === rowButton, 'the focus did not come back to the row');
  });

  as('P47-24f "Dividir" (a window of Pessoas) opened from the actions of a row gives the focus back to the row', async () => {
    document.body.innerHTML = '<div id="root"></div>';
    globalThis.__translations = undefined;
    const root = B.createRoot(document.getElementById('root'));
    // The row opens its actions; "Dividir" closes them and opens the window of Pessoas in the same render
    const render = (state) => root.render(B.createElement('div', null,
      B.createElement('button', { type: 'button', 'data-testid': 'row', onClick: () => render('actions') }, 'Farmácia'),
      state === 'actions' ? B.createElement('button', { type: 'button', 'data-testid': 'split', onClick: () => render('split') }, 'Dividir') : null,
      B.createElement(B.DialogShell, { open: state === 'split', onClose: () => render('none'), canClose: true, titleId: 'split-title', title: 'Dividir' }, B.createElement('p', null, 'Exemplo'))));
    await B.act(async () => { render('none'); });
    current = { root };
    const rowButton = byId('row');
    rowButton.focus();
    await click(rowButton);
    byId('split').focus();
    await click(byId('split'));
    await flush(5);
    assert.ok(document.querySelector('[role="dialog"]'), 'the window did not open');
    await B.act(async () => { document.defaultView.dispatchEvent(new document.defaultView.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); });
    await flush(5);
    assert.equal(document.querySelector('[role="dialog"]'), null, 'Esc did not close it');
    assert.ok(document.activeElement === rowButton, `the focus did not come back to the row (${document.activeElement?.tagName})`);
  });

  as('Extrato search: while searching every month, a line under the search says so; without a search it is not there', async () => {
    await mount(B.createElement(B.MobileExtrato, props({ searchInput: 'farmácia', searchAllMonths: true })));
    assert.match(byId('extrato-search-scope')?.textContent ?? '', /Procurando em todos os meses/);
    await unmount();
    await mount(B.createElement(B.MobileExtrato, props({ searchInput: '', searchAllMonths: false })));
    assert.equal(byId('extrato-search-scope'), null);
  });
}
