import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { check, frontSrc } from './harness.mts';

// Mobile shell (lote R0): tab and "Mais" mapping, header screen, Extrato badge text, month arithmetic.
// Invented data only. MOBILE_SHELL_MODULE points the suite at a mutated copy of utils/mobileShell.ts.
const msPath = process.env.MOBILE_SHELL_MODULE || frontSrc('utils/mobileShell.ts');
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const S: any = await import(pathToFileURL(msPath).href);

console.log('\n[mobile shell] utils/mobileShell.ts');

check('five tabs in order: Início, Fluxo, Cartões, Extrato, Economias (P27 L5: Economias has its own screen)', () => {
  assert.deepEqual(
    S.SHELL_TABS.map((t: { label: string; path: string }) => [t.label, t.path]),
    [
      ['Início', '/app'],
      ['Fluxo', '/app/cash-flow'],
      ['Cartões', '/app/credit-cards'],
      ['Extrato', '/app/transactions'],
      ['Economias', '/app/savings'],
    ],
  );
});

check('tabForPath: each tab route is its own tab; sub-routes keep the tab; goals, net worth, investments and income live in Economias', () => {
  assert.equal(S.tabForPath('/app'), 'home');
  assert.equal(S.tabForPath('/app/cash-flow'), 'cashFlow');
  assert.equal(S.tabForPath('/app/credit-cards'), 'creditCards');
  assert.equal(S.tabForPath('/app/transactions'), 'transactions');
  assert.equal(S.tabForPath('/app/savings'), 'savings');
  assert.equal(S.tabForPath('/app/goals'), 'savings');
  assert.equal(S.tabForPath('/app/net-worth'), 'savings');
  assert.equal(S.tabForPath('/app/investments'), 'savings');
  assert.equal(S.tabForPath('/app/investments/acc-1/pos-2'), 'savings');
  assert.equal(S.tabForPath('/app/income'), 'savings');
  assert.equal(S.tabForPath('/app/people'), null);
  assert.equal(S.tabForPath('/app/income/abc'), 'savings');
});

check('Mais: Gastos, Fechamento, Pessoas, Ajustes (P27 L4); Gastos opens its own screen (P27 L6)', () => {
  for (const p of ['/app/accounts', '/app/recurring', '/app/budgets', '/app/review', '/app/people', '/app/reports', '/app/captures', '/app/settings', '/app/month-close']) {
    assert.equal(S.tabForPath(p), null, p);
  }
  assert.deepEqual(
    S.MORE_ITEMS.map((m: { screen: string; label?: string }) => [m.screen, m.label ?? null]),
    [['spending', 'Gastos'], ['monthClose', 'Fechamento'], ['people', 'Pessoas'], ['settings', 'Ajustes']],
  );
});

check('no screen waits in "Outras telas" any more: accounts, recurring and captures belong to Ajustes (P27 L7)', () => {
  assert.deepEqual(S.MORE_OTHER_ITEMS, []);
  for (const p of ['/app/accounts', '/app/recurring', '/app/captures']) assert.equal(S.moreItemForPath(p)?.screen, 'settings', p);
});

check('every screen of App.tsx is a tab or an item of the Mais (no route loses its way from the shell)', () => {
  // Read from the router itself, so a new screen without a way from the shell fails here (the L4 list forgot two).
  const app = readFileSync(frontSrc('App.tsx'), 'utf-8');
  // The routes that only redirect (the old screens of P32 L1, to Gastos) have no screen of their own.
  const children = [...app.matchAll(/<Route\s+path="([a-z][a-z-]*)[^"]*"\s+element=\{<(\w+)/g)]
    .filter((m) => m[2] !== 'LegacyRouteRedirect')
    .map((m) => m[1]);
  const routes = ['/app', ...new Set(children.map((c) => `/app/${c}`))];
  assert.ok(routes.includes('/app/net-worth') && routes.includes('/app/investments') && routes.includes('/app/savings'), routes.join(' '));
  for (const p of routes) {
    assert.ok(S.screenForPath(p) !== null, `${p} has a screen`);
    assert.ok(S.tabForPath(p) !== null || S.moreItemForPath(p) !== null, `${p} is reachable`);
  }
});

check('the Mais has at most four items in its first group (rule of the spec: no menu grows back)', () => {
  assert.ok(S.MORE_ITEMS.length <= 4);
});

check('a pending invite marks the avatar that opens the Mais (the bell left the header)', () => {
  assert.equal(S.avatarHasPending({ invites: 0 }), false);
  assert.equal(S.avatarHasPending({ invites: 2 }), true);
  assert.equal(S.avatarHasPending({ invites: Number.NaN }), false);
});

check('moreItemForPath: a tab route opens no "Mais" item; a Mais route opens its own; sub-routes count', () => {
  assert.equal(S.moreItemForPath('/app/transactions'), null);
  assert.equal(S.moreItemForPath('/app/accounts')?.screen, 'settings');
  assert.equal(S.moreItemForPath('/app/month-close')?.screen, 'monthClose');
  assert.equal(S.moreItemForPath('/app/income/simulator'), null);
  assert.equal(S.moreItemForPath('/app/settings')?.screen, 'settings');
});

check('screenForPath: prefix must end at a segment (/app/transactionsX is not the transactions screen)', () => {
  assert.equal(S.screenForPath('/app/transactionsX'), null);
  assert.equal(S.screenForPath('/app/transactions/123'), 'transactions');
  assert.equal(S.screenForPath('/app/income/simulator'), 'income');
  assert.equal(S.screenForPath('/elsewhere'), null);
});

check('the month selector is declared by the Extrato (lote R1) and by the Cartões (lote R3); the other screens wait for their lotes', () => {
  assert.equal(S.usesMonthSelector('transactions'), true);
  assert.equal(S.usesMonthSelector('creditCards'), true);
  assert.equal(S.usesMonthSelector('home'), true);
  assert.equal(S.usesMonthSelector('spending'), true);
  for (const s of ['people', 'cashFlow', 'accounts', 'goals', 'monthClose']) {
    assert.equal(S.usesMonthSelector(s), false, s);
  }
  assert.equal(S.usesMonthSelector(null), false);
});

check('extratoTabName: plain name at zero; singular and plural with the count', () => {
  assert.equal(S.extratoTabName(0), 'Extrato');
  assert.equal(S.extratoTabName(-3), 'Extrato');
  assert.equal(S.extratoTabName(1), 'Extrato, 1 captura esperando confirmação');
  assert.equal(S.extratoTabName(4), 'Extrato, 4 capturas esperando confirmação');
});

check('extratoBadgeText: empty at zero, capped at 99+', () => {
  assert.equal(S.extratoBadgeText(0), '');
  assert.equal(S.extratoBadgeText(7), '7');
  assert.equal(S.extratoBadgeText(99), '99');
  assert.equal(S.extratoBadgeText(100), '99+');
});

check('shiftMonthKey: across the year boundary both ways, and with a multi-month jump', () => {
  assert.equal(S.shiftMonthKey('2026-11', 1), '2026-12');
  assert.equal(S.shiftMonthKey('2026-12', 1), '2027-01');
  assert.equal(S.shiftMonthKey('2026-01', -1), '2025-12');
  assert.equal(S.shiftMonthKey('2026-03', -14), '2025-01');
  assert.equal(S.shiftMonthKey('2026-11', 0), '2026-11');
});

check('monthKeyOf uses the local calendar month, zero-padded', () => {
  assert.equal(S.monthKeyOf(new Date(2026, 0, 5)), '2026-01');
  assert.equal(S.monthKeyOf(new Date(2026, 10, 30)), '2026-11');
});

check('headerTitleFor: each tab route titles the header with the tab label (Extrato, not Transações)', () => {
  for (const tab of S.SHELL_TABS) {
    assert.equal(S.headerTitleFor(tab.path), tab.label, tab.path);
  }
  assert.equal(S.headerTitleFor('/app/transactions/123'), 'Extrato');
  assert.equal(S.headerTitleFor('/app/accounts'), null);
});

check('monthLabelPt: lowercase month name and year', () => {
  assert.equal(S.monthLabelPt('2026-11'), 'novembro de 2026');
  assert.equal(S.monthLabelPt('2027-03'), 'março de 2027');
});


check('the review page (P26) left the app (P32 L1): its old route opens no screen and no Mais item', () => {
  assert.equal(S.screenForPath('/app/review'), null);
  assert.equal(S.moreItemForPath('/app/review'), null);
});
