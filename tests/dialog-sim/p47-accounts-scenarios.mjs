// P47 #17: Contas opens with the accounts, one balance each, and the total; the statement of an account opens with a
// tap, in a view of its own, with the line of the Extrato (no account name on each entry, the category only when it says
// something the name does not) and without the footer "Todas as N transações foram carregadas". Drives the REAL Accounts
// page at a phone width and at a computer width (one central column in both). Every name and amount is invented.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { atWidth, countMoney } from './demo-guard.mjs';
import { lendDom } from './dom-lend.mjs';

export function registerAccountsScenarios({ B, w, fake, scenario, flush, click }) {
  if (!B.AccountsPage) return;
  const ptBR = JSON.parse(fs.readFileSync(new URL('../../src/i18n/pt-BR.json', import.meta.url), 'utf8'));
  const today = new Date().toISOString().slice(0, 10);
  const ACCOUNTS = [
    { id: 'acc-a', householdId: 'h1', name: 'Conta Inventada', type: 'CHECKING', isActive: true, balance: 1000, availableBalance: 1000, totalBalance: 1000, allocatedBalance: 0 },
    { id: 'acc-b', householdId: 'h1', name: 'Poupança Inventada', type: 'SAVINGS', isActive: true, balance: 2000, availableBalance: 2000, totalBalance: 2000, allocatedBalance: 0 },
    { id: 'acc-c', householdId: 'h1', name: 'Corretora Inventada', type: 'INVESTMENT', isActive: true, balance: 3000, availableBalance: 3000, totalBalance: 3000, allocatedBalance: 0 },
  ];
  const TXS = [
    { id: 't1', householdId: 'h1', accountId: 'acc-a', type: 'EXPENSE', description: 'Farmácia', amount: 64.8, accountAmount: -64.8, categoryName: 'PHARMACY', date: `${today}T12:00:00.000Z`, paid: true, createdAt: `${today}T12:00:00.000Z`, updatedAt: `${today}T12:00:00.000Z` },
    { id: 't2', householdId: 'h1', accountId: 'acc-a', type: 'EXPENSE', description: 'Mercadinho', amount: 30, accountAmount: -30, categoryName: 'FOOD', date: `${today}T12:00:00.000Z`, paid: true, createdAt: `${today}T12:00:00.000Z`, updatedAt: `${today}T12:00:00.000Z` },
  ];
  let current = null;
  let restore = null;
  async function mount(route = '/app/accounts') {
    document.body.innerHTML = '<div id="root"></div>';
    restore = lendDom(w);
    w.localStorage.clear();
    globalThis.__translations = ptBR;
    globalThis.__currentUser = { uid: 'u1' };
    globalThis.__defaultHousehold = 'h1';
    globalThis.__household = { id: 'h1', name: 'Pessoal' };
    globalThis.__accountsPayload = { accounts: JSON.parse(JSON.stringify(ACCOUNTS)), totals: [] };
    globalThis.__transactionsFor = (params) => ({ data: TXS.filter((t) => !params.accountId || t.accountId === params.accountId), pagination: { nextCursor: null, hasMore: false, total: 2 } });
    fake.calls = [];
    const client = new B.QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false } } });
    const root = B.createRoot(document.getElementById('root'));
    await B.act(async () => {
      root.render(B.createElement(B.QueryClientProvider, { client }, B.createElement(B.MemoryRouter, { initialEntries: [route] }, B.createElement(B.TransactionsProvider, null, B.createElement(B.AccountsPage)))));
    });
    current = root;
    await flush(80);
  }
  async function unmount() {
    if (current) { const r = current; current = null; await B.act(async () => { r.unmount(); }); }
    document.body.innerHTML = '';
    delete globalThis.__transactionsFor;
    delete globalThis.__translations;
    restore?.();
    restore = null;
  }
  const as = (name, fn) => scenario(name, async () => { try { await fn(); } finally { await unmount(); } });
  const text = () => document.body.textContent ?? '';
  const count = (needle) => text().split(needle).length - 1;
  const accountRow = (name) => [...document.querySelectorAll('[data-testid="account-row"]')].find((b) => b.textContent.includes(name));

  for (const wide of [false, true]) {
    const suffix = wide ? ' (computer)' : '';
    as(`P47-17a Contas opens with the accounts, one balance each, and the total; no entry on the screen${suffix}`, async () => {
      await atWidth(w, wide, async () => {
        await mount();
        assert.ok(accountRow('Conta Inventada'), `no row for the account: ${text().slice(0, 300)}`);
        assert.ok(!text().includes('Farmácia') && !text().includes('Mercadinho'), 'the statement of an account is on the list');
        for (const value of ['1000.00', '2000.00', '3000.00']) assert.equal(count(value), 1, `the balance ${value} shows ${count(value)} times`);
        assert.equal(count('6000.00'), 1, 'the total shows once');
        assert.ok(countMoney(text()) <= 4, `Contas shows ${countMoney(text())} values of money (goal: at most 4)`);
      });
    });

    as(`P47-17b a tap on an account opens its statement: the balance once, the entries without the account name, no footer${suffix}`, async () => {
      await atWidth(w, wide, async () => {
        await mount();
        await click(accountRow('Conta Inventada'));
        await flush(40);
        assert.match(text(), /Farmácia/);
        assert.ok(document.activeElement?.dataset?.testid === 'account-title', 'the focus is not on the title of the account');
        assert.equal(count('1000.00'), 1, 'the balance of the account repeats');
        assert.equal(count('Conta Inventada'), 1, 'the name of the account repeats on the entries');
        assert.ok(!/foram carregadas/.test(text()), 'the footer "Todas as N transações foram carregadas" stays');
        // "Farmácia" in the category of "Farmácia" says nothing: once per entry
        const farm = [...document.querySelectorAll('li')].find((li) => li.textContent.includes('Farmácia'));
        assert.equal(farm.textContent.split('Farmácia').length - 1, 1, `"Farmácia / Farmácia": ${farm.textContent}`);
        const back = document.querySelector('[data-testid="accounts-back"]');
        assert.ok(back, 'no way back to the list');
        await click(back);
        await flush(20);
        assert.ok(accountRow('Poupança Inventada') && !text().includes('Farmácia'), 'back did not return to the list');
        assert.ok(document.activeElement === accountRow('Conta Inventada'), 'the focus did not return to the row of the account');
      });
    });
  }
}
