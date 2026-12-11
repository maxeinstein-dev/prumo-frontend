import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { pathToFileURL } from 'node:url';
import { check, checkAsync, frontSrc } from './harness.mts';

// P32 L1 (specs/planos/P32-enxugamento.md): the old screens (painel clássico, Relatórios, Revisão) leave the app. Their
// routes redirect to Gastos (replace, the query string kept); no route, link, menu or analytics name points to them; the
// Ctrl+K lists the nine destinations of the menu; "Revisar os gastos do mês" lands on "Onde cortar" of Gastos.
// Invented values only.

const read = (rel: string): string => readFileSync(frontSrc(rel), 'utf8');
const sourceFiles = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.(tsx?|mts)$/.test(name) ? [path] : [];
  });

const REMOVED_PAGES = ['pages/ClassicDashboard.tsx', 'pages/Reports.tsx', 'pages/Review.tsx'];
/** The routes that leave the app (the nested ones are relative to /app). */
const REMOVED_PATHS = ['/app/reports', '/app/reports/classic', '/app/review', '/reports'];

console.log('\n[P32 L1] telas antigas: rotas, casca, Gastos, Fechamento, Ctrl+K');

// ---- rotas ---------------------------------------------------------------------------------------------------------

check('the three old pages are gone from the source', () => {
  for (const page of REMOVED_PAGES) assert.equal(existsSync(frontSrc(page)), false, page);
});

check('App.tsx: the old routes redirect to Gastos with LegacyRouteRedirect (replace, query kept)', () => {
  const app = read('App.tsx');
  assert.doesNotMatch(app, /ClassicDashboard|pages\/Reports|pages\/Review/);
  assert.doesNotMatch(app, /element=\{<(Review|Reports|ClassicDashboard) \/>\}/);
  const redirects = [
    '<Route path="/reports" element={<LegacyRouteRedirect to="/app/spending" />} />',
    '<Route path="review" element={<LegacyRouteRedirect to="/app/spending" />} />',
    '<Route path="reports" element={<LegacyRouteRedirect to="/app/spending" />} />',
    '<Route path="reports/classic" element={<LegacyRouteRedirect to="/app/spending" />} />',
  ];
  for (const line of redirects) assert.ok(app.includes(line), `missing: ${line}`);
  assert.ok(app.includes('<Navigate to={`${to}${search}`} replace />'), 'LegacyRouteRedirect must replace the history entry');
});

await checkAsync('the shell opens nothing for a removed route (phone and desktop)', async () => {
  const S: any = await import(pathToFileURL(frontSrc('utils/mobileShell.ts')).href); // eslint-disable-line @typescript-eslint/no-explicit-any
  const D: any = await import(pathToFileURL(frontSrc('utils/desktopShell.ts')).href); // eslint-disable-line @typescript-eslint/no-explicit-any
  for (const p of REMOVED_PATHS) {
    assert.equal(S.screenForPath(p), null, `phone screen for ${p}`);
    const nav = D.desktopNav(p, 0);
    const open = nav.tabs.filter((t: { active: boolean }) => t.active).length + nav.more.filter((m: { active: boolean }) => m.active).length;
    assert.equal(open, 0, `desktop item open for ${p}`);
  }
});

check('no link, menu, shell or analytics name points to a removed route (App.tsx keeps the redirects)', () => {
  const offenders = sourceFiles(frontSrc(''))
    .map((file) => relative(frontSrc(''), file))
    .filter((file) => file !== 'App.tsx')
    .filter((file) => /\/app\/(reports|review)\b|['"`]\/reports\b/.test(readFileSync(frontSrc(file), 'utf8')));
  assert.deepEqual(offenders, []);
});

// ---- Gastos e Fechamento -------------------------------------------------------------------------------------------

check('Gastos: no "Mais relatórios", no link to the old panel or to the reports (the budgets link left in L5)', () => {
  const spending = read('pages/Spending.tsx');
  for (const gone of ['Mais relatórios', 'Painel clássico', 'REPORTS_PATH', 'CLASSIC_DASHBOARD_PATH', 'spending-more-reports', 'spending-classic-panel']) {
    assert.ok(!spending.includes(gone), `Spending.tsx still has ${gone}`);
  }
  assert.ok(!spending.includes('spending-all-budgets'), 'the budgets link left with the screen (P32 L5)');
});

check('Gastos: "Onde cortar" has the anchor the Fechamento link points to, reads the month of the link and scrolls to it', () => {
  const spending = read('pages/Spending.tsx');
  assert.ok(spending.includes('id="spending-cut"'), 'anchor id="spending-cut" on the cut block');
  assert.ok(spending.includes('useSearchParams'), 'Gastos reads the query string');
  assert.ok(spending.includes('reviewMonthFromParam'), 'the month of the link is clamped like the old review');
  assert.ok(spending.includes('setMonthKey'), 'the selected month follows the link');
  assert.ok(spending.includes('scrollIntoView'), 'the screen scrolls to the block when the link brings the hash');
});

await checkAsync('Fechamento: "Revisar os gastos do mês" goes to the "Onde cortar" block of Gastos, with the month', async () => {
  const R: any = await import(pathToFileURL(frontSrc('utils/review.ts')).href); // eslint-disable-line @typescript-eslint/no-explicit-any
  assert.equal(R.reviewHref('2026-11'), '/app/spending?month=2026-11#spending-cut');
});

check('Extrato keeps "Exportar CSV" (guard: the old reports did not take it with them)', () => {
  // English phase 3: the label comes from the translations (statementExportCsv).
  assert.match(read('components/transactions/MobileExtrato.tsx'), /statementExportCsv/);
  assert.equal(JSON.parse(read('i18n/pt-BR.json')).statementExportCsv, 'Exportar CSV');
  assert.ok(!read('components/transactions/MobileExtrato.tsx').includes('tests/t88 looks for these words'), 'the comment that only fed the old check is gone');
});

// ---- Ctrl+K --------------------------------------------------------------------------------------------------------

await checkAsync('Ctrl+K: the navigation lists exactly the nine destinations, in the order of the menu', async () => {
  const C: any = await import(pathToFileURL(frontSrc('utils/commandDestinations.ts')).href); // eslint-disable-line @typescript-eslint/no-explicit-any
  const destinations = C.commandDestinations();
  assert.deepEqual(destinations.map((d: { label: string }) => d.label), [
    'Início', 'Fluxo', 'Cartões', 'Extrato', 'Economias', 'Gastos', 'Fechamento', 'Pessoas', 'Ajustes',
  ]);
  assert.deepEqual(destinations.map((d: { path: string }) => d.path), [
    '/app', '/app/cash-flow', '/app/credit-cards', '/app/transactions', '/app/savings',
    '/app/spending', '/app/month-close', '/app/people', '/app/settings',
  ]);
});

check('CommandMenu.tsx: destinations come from commandDestinations; the removed commands are gone (the create actions keep their pages)', () => {
  const menu = read('components/CommandMenu.tsx');
  assert.match(menu, /commandDestinations\(\)/);
  for (const gone of [
    "navigate('/')", "navigate('/app/reports')", 'usePWAInstall', 'onRestartOnboarding', 'onShowConfetti', 'useDemoBlur', 'toggleBlur', 'commandMenuShowConfetti',
  ]) {
    assert.ok(!menu.includes(gone), `CommandMenu.tsx still has ${gone}`);
  }
  const context = read('context/CommandMenuContext.tsx');
  assert.ok(!context.includes('onShowConfetti={') && !context.includes('onRestartOnboarding={'), 'the context still feeds the removed commands');
});

check('Ctrl+K: "Resumo do mês" comes from the translations, not a fixed English label', () => {
  const menu = read('components/CommandMenu.tsx');
  assert.ok(!menu.includes('Monthly Recap'), 'the English label is still in CommandMenu.tsx');
  assert.ok(menu.includes('commandMenuMonthlyRecap'), 'the label must come from the translations');
  const pt = read('i18n/pt-BR.json');
  assert.match(pt, /"commandMenuMonthlyRecap": "Resumo do mês"/);
});

check('Layout: no handler of the Ctrl+K for "restartOnboarding"; Ajustes has no restart either (P32 L4)', () => {
  const layout = read('components/Layout.tsx');
  assert.ok(!layout.includes("registerHandler('restartOnboarding'"), 'the Ctrl+K restart handler is still registered');
  assert.ok(!read('pages/Settings.tsx').includes('handleRestartOnboarding'), 'Ajustes lost its restart with the rest of the presentation (P32 L4)');
});
