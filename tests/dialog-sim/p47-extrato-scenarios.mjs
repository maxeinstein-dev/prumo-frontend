// P47 #05: the REAL mobile Extrato under jsdom: search and "Filtros" on one line (the chips, the account and the total
// inside), the total of a day only with two entries or more, the second line of an entry without what the first says.
// Every value is invented.
import assert from 'node:assert/strict';
import fs from 'node:fs';

export function registerExtratoScenarios({ B, scenario, flush, all }) {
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
}
