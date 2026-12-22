import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { check, frontSrc } from './harness.mts';

// P27 L9 (specs/redesign-enxuto.md, sections 2 to 5): the desktop shell has the same structure as the phone's. The menu
// reads the one list of tabs and Mais items (utils/mobileShell.ts), the Início is the four blocks, the old panel waits
// behind "Mais relatórios", the bell is gone, Cartões keeps a way to import, and the bank notices appear on desktop too.
// DESKTOP_SHELL_MODULE points to a changed copy of utils/desktopShell.ts (bite-checks). Invented values only.
const desktopPath = process.env.DESKTOP_SHELL_MODULE || frontSrc('utils/desktopShell.ts');
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const D: any = await import(pathToFileURL(desktopPath).href);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const S: any = await import(pathToFileURL(frontSrc('utils/mobileShell.ts')).href);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const N: any = await import(pathToFileURL(frontSrc('utils/bankNotices.ts')).href);

const read = (rel: string): string => readFileSync(frontSrc(rel), 'utf-8');

console.log('\n[computador] utils/desktopShell.ts, Layout, Início, rotas');

// ---- o menu: a mesma lista do celular --------------------------------------------------------------------------

check('desktopNav: the five destinations of the phone, in the same order', () => {
  const nav = D.desktopNav('/app', 0);
  assert.deepEqual(nav.tabs.map((t: { id: string }) => t.id), S.SHELL_TABS.map((t: { id: string }) => t.id));
  assert.deepEqual(nav.tabs.map((t: { id: string }) => t.id), ['home', 'cashFlow', 'creditCards', 'transactions', 'savings']);
  assert.deepEqual(nav.tabs.map((t: { path: string }) => t.path), S.SHELL_TABS.map((t: { path: string }) => t.path));
});

check('desktopNav: the Mais has Gastos, Fechamento, Pessoas and Ajustes, the same items as the phone', () => {
  const nav = D.desktopNav('/app', 0);
  assert.deepEqual(nav.more.map((m: { screen: string }) => m.screen), ['spending', 'monthClose', 'people', 'settings']);
  assert.deepEqual(nav.more.map((m: { path: string }) => m.path), S.MORE_ITEMS.map((m: { path: string }) => m.path));
  assert.ok(nav.more.length <= 4);
});

check('desktopNav: the screens that became children mark the parent destination as open', () => {
  const open = (path: string) => {
    const nav = D.desktopNav(path, 0);
    return [
      ...nav.tabs.filter((t: { active: boolean }) => t.active).map((t: { id: string }) => t.id),
      ...nav.more.filter((m: { active: boolean }) => m.active).map((m: { screen: string }) => m.screen),
    ];
  };
  for (const p of ['/app/net-worth', '/app/investments', '/app/investments/acc-1', '/app/income', '/app/income/simulator', '/app/goals']) assert.deepEqual(open(p), ['savings'], p);
  for (const p of ['/app/review', '/app/reports', '/app/reports/classic', '/app/budgets']) assert.deepEqual(open(p), [], p);
  for (const p of ['/app/accounts', '/app/recurring', '/app/captures']) assert.deepEqual(open(p), ['settings'], p);
  assert.deepEqual(open('/app'), ['home']);
  assert.deepEqual(open('/app/transactions'), ['transactions']);
  assert.deepEqual(open('/app/month-close'), ['monthClose']);
});

check('desktopNav: every route of App.tsx opens exactly one item of the menu (no screen without a way from it)', () => {
  const app = read('App.tsx');
  const children = [...app.matchAll(/<Route\s+path="([a-z][a-z-]*(?:\/[a-z][a-z-]*)?)[^"]*"/g)].map((m) => m[1]);
  const routes = ['/app', ...new Set(children.map((c) => `/app/${c}`))].filter((r) => S.screenForPath(r) !== null);
  assert.ok(!routes.includes('/app/budgets') && routes.includes('/app/spending'), routes.join(' '));
  for (const p of routes) {
    const nav = D.desktopNav(p, 0);
    const n = nav.tabs.filter((t: { active: boolean }) => t.active).length + nav.more.filter((m: { active: boolean }) => m.active).length;
    assert.equal(n, 1, `${p} opens ${n} items`);
  }
});

check('desktopNav: the Extrato carries the captures waiting, as on the phone, and nothing else does', () => {
  const nav = D.desktopNav('/app', 3);
  assert.equal(nav.tabs.find((t: { id: string }) => t.id === 'transactions').badge, '3');
  assert.equal(D.desktopNav('/app', 120).tabs.find((t: { id: string }) => t.id === 'transactions').badge, '99+');
  assert.equal(D.desktopNav('/app', 0).tabs.find((t: { id: string }) => t.id === 'transactions').badge, '');
  assert.ok(nav.tabs.filter((t: { id: string }) => t.id !== 'transactions').every((t: { badge: string }) => t.badge === ''));
});

check('the menu has no list of its own: Layout and DesktopNav read SHELL_TABS and MORE_ITEMS through desktopShell', () => {
  const layout = read('components/Layout.tsx');
  const nav = read('components/DesktopNav.tsx');
  assert.match(layout, /<DesktopNav\b/);
  assert.match(nav, /from ['"]\.\.\/utils\/desktopShell['"]/);
  const shell = read('utils/desktopShell.ts');
  assert.match(shell, /SHELL_TABS/);
  assert.match(shell, /MORE_ITEMS/);
  assert.match(shell, /tabForPath/);
  assert.match(shell, /moreItemForPath/);
  for (const [name, source] of [['Layout.tsx', layout], ['DesktopNav.tsx', nav], ['desktopShell.ts', shell]] as const) {
    // desktopShell.ts names one route that is not an item of the menu (the old panel); the others name none
    if (name !== 'desktopShell.ts') assert.doesNotMatch(source, /['"`]\/app\/[a-z]/, `${name} lists a route of its own`);
    assert.doesNotMatch(source, /\bnavItems\b/, `${name} keeps a navItems list`);
    assert.doesNotMatch(source, /path:\s*['"`]\/app/, `${name} has an item with its own path`);
  }
});

check('the avatar of the desktop menu carries no invite dot (P32 L4: the invites left the screens)', () => {
  const source = read('components/Layout.tsx') + read('components/DesktopNav.tsx');
  assert.doesNotMatch(source, /avatarHasPending\(/);
  assert.doesNotMatch(source, /usePendingInvites/);
  assert.doesNotMatch(source, /data-testid="avatar-dot"/);
});

// ---- cabeçalho: sino fora, seletor de mês só nas telas da regra -------------------------------------------------

check('the bell left the desktop header (invites live in Ajustes, as on the phone)', () => {
  assert.doesNotMatch(read('components/Layout.tsx'), /InvitesNotification/);
});

check('desktop month selector: only screens of the phone rule, and none outside it', () => {
  for (const screen of D.DESKTOP_MONTH_SELECTOR_SCREENS) assert.ok(S.MONTH_SELECTOR_SCREENS.has(screen), `${screen} is not in the rule`);
  assert.equal(D.desktopUsesMonthSelector('home'), true);
  assert.equal(D.desktopUsesMonthSelector('spending'), true);
  // P47 #22: Cartões is one screen at every width and reads the month of the header on the computer too
  assert.equal(D.desktopUsesMonthSelector('creditCards'), true);
  // P47 #24: the Extrato too
  assert.equal(D.desktopUsesMonthSelector('transactions'), true);
  assert.equal(D.desktopUsesMonthSelector('people'), true);
  for (const screen of ['cashFlow', 'savings', 'reports', 'settings', 'monthClose', 'budgets', 'review', null]) {
    assert.equal(D.desktopUsesMonthSelector(screen), false, String(screen));
  }
});

check('the desktop header draws the month selector through that rule, and Gastos does not draw a second one', () => {
  assert.match(read('components/Layout.tsx'), /desktopUsesMonthSelector\(/);
  assert.doesNotMatch(read('pages/Spending.tsx'), /<MonthSelector\b/);
});

// ---- Início do computador: os quatro blocos ---------------------------------------------------------------------

check('the desktop Início is the phone Início (same component, same homeBlocks, wider) and brings no widget of the old panel', () => {
  const dashboard = read('pages/Dashboard.tsx');
  assert.match(dashboard, /<MobileHome\b/);
  assert.match(dashboard, /wide/);
  for (const old of ['DashboardWidgetsRenderer', 'DashboardFilters', 'SummaryCards', 'BudgetAlerts', 'useDashboardData', 'useDashboardPreferences', 'DashboardWidgetConfig', 'MonthlyRecap', 'ClassicDashboard']) {
    assert.doesNotMatch(dashboard, new RegExp(old), `Dashboard.tsx still brings ${old}`);
  }
  const home = read('components/home/MobileHome.tsx');
  assert.match(home, /homeBlocks\(/);
  assert.match(home, /\bwide\b/);
  // the shared component brings no widget of the old panel either (it would show on the phone too)
  assert.doesNotMatch(home, /from ['"](\.\.\/)+components\/(widgets|dashboard)['"]|from ['"]\.\.\/(widgets|dashboard)['"]/);
});

// ---- Cartões: importação no computador ---------------------------------------------------------------------------

check('Cartões (one screen at every width, P47 #22) opens the import with the selected card, by the same words as the phone', () => {
  assert.equal(D.DESKTOP_CARD_IMPORT_LABEL, 'Importar a fatura deste cartão');
  assert.match(read('components/credit-cards/MobileCreditCards.tsx'), /cx\('cardsImportInvoice'\)/);
  const source = read('pages/CreditCards.tsx');
  for (const lang of ['pt-BR', 'en-US']) {
    const dict = JSON.parse(read(`i18n/${lang}.json`));
    assert.equal(dict.shellCardImport, dict.cardsImportInvoice, lang);
  }
  assert.match(source, /onImport=\{\(\) => setIsImportOpen\(true\)\}/);
  assert.match(source, /defaultAccountId=\{selectedAccountId \|\| null\}/);
});

check('P47 #22: the page of Cartões draws the phone screen at every width, without a computer branch of its own', () => {
  const source = read('pages/CreditCards.tsx');
  assert.match(source, /<MobileCreditCards\b/);
  assert.doesNotMatch(source, /useIsMobileShell|isMobileShell/, 'the page still depends on the width');
  for (const gone of ['MonthNavigator', 'CreditCardCommitmentPanel', 'CardsNoticeStrip']) {
    assert.doesNotMatch(source, new RegExp(`\\b${gone}\\b`), `the page still uses ${gone}`);
  }
});

// ---- faixas do banco no computador -------------------------------------------------------------------------------

check('the bank notice strips of L8 appear on desktop in the screens of NOTICE_PLACE', () => {
  const placed = new Set(Object.values(N.NOTICE_PLACE).flat());
  assert.ok(placed.has('cashFlow') && placed.has('extrato') && placed.has('savings'));
  // P47 #22: Cartões no longer draws the strip at any width (the Início tells the difference with the bank)
  assert.doesNotMatch(read('pages/CreditCards.tsx'), /<CardsNoticeStrip\b/);
  // P47 #21: the Fluxo is one screen at every width; the page draws MobileCashFlow, which draws the strip
  assert.match(read('pages/CashFlow.tsx'), /<MobileCashFlow\b/);
  assert.match(read('components/cashflow/MobileCashFlow.tsx'), /<BalanceNoticeStrip\b/);
  // P47 #24: the Extrato is one screen at every width; MobileExtrato draws the strip
  assert.match(read('pages/Transactions.tsx'), /<MobileExtrato\b/);
  assert.match(read('components/transactions/MobileExtrato.tsx'), /<BalanceNoticeStrip\b/);
  assert.match(read('pages/Savings.tsx'), /savings-portfolio-warning/);
});

check('the monthly recap opens from the new Início on desktop only, and no longer from the old panel (P32 L4: no news modal)', () => {
  // Decision of 02/12/2026: they were desktop-only on the old Início; they stay desktop-only and move with it.
  const home = read('pages/Dashboard.tsx');
  assert.match(home, /import StartupNotices from '\.\.\/components\/home\/StartupNotices'/);
  assert.match(home, /!isMobileShell && <StartupNotices \/>/);
  const notices = read('components/home/StartupNotices.tsx');
  assert.doesNotMatch(notices, /<WhatsNewModal\b/, 'the news modal left (P32 L4)');
  assert.match(notices, /<MonthlyRecapModal\b/);
});

check('P47 #24: the page of the Extrato draws the phone screen at every width, without a computer branch of its own', () => {
  const source = read('pages/Transactions.tsx');
  assert.match(source, /<MobileExtrato\b/);
  assert.doesNotMatch(source, /useIsMobileShell|isMobileShell/, 'the page still depends on the width');
  assert.doesNotMatch(source, /<TransactionList\b|<TransactionActionsMenu\b/, 'the computer list is still on the page');
});
