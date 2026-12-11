import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { pathToFileURL } from 'node:url';
import { check, checkAsync, frontSrc } from './harness.mts';

// P32 L5 (specs/planos/P32-enxugamento.md): a tela Orçamentos sai. Tudo o que só ela fazia passa para a tela Gastos:
// a medida do teto (inteiro ou parte própria) e o último mês em vigor no diálogo do teto ("Mais opções"), e apagar
// (ou encerrar) um teto. `/app/budgets` e `/budgets` redirecionam para Gastos com a query string; nenhum link, menu,
// atalho ou nome de análise aponta mais para a rota. Valores inventados.

const read = (rel: string): string => readFileSync(frontSrc(rel), 'utf8');
const sourceFiles = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.(tsx?|mts)$/.test(name) ? [path] : [];
  });

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const S: any = await import(pathToFileURL(frontSrc('utils/spendingScreen.ts')).href);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const Shell: any = await import(pathToFileURL(frontSrc('utils/mobileShell.ts')).href);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const D: any = await import(pathToFileURL(frontSrc('utils/desktopShell.ts')).href);
const EN = JSON.parse(readFileSync(frontSrc('i18n/en-US.json'), 'utf8')) as Record<string, string>;
const PT = JSON.parse(readFileSync(frontSrc('i18n/pt-BR.json'), 'utf8')) as Record<string, string>;

console.log('\n[P32 L5] Orçamentos dentro de Gastos');

// ---- a rota -------------------------------------------------------------------------------------------------------

check('the Orçamentos page and the components only it used are gone from the source', () => {
  for (const file of [
    'pages/Budgets.tsx',
    'components/BudgetModal.tsx',
    'components/BudgetActionsMenu.tsx',
    'components/budgets/BudgetItem.tsx',
    'components/budgets/BudgetList.tsx',
    'components/budgets/index.ts',
    'components/widgets/BudgetVsRealizedWidget.tsx',
  ]) assert.equal(existsSync(frontSrc(file)), false, file);
});

check('App.tsx: /app/budgets and /budgets redirect to Gastos (replace, query string kept) and the page is not loaded', () => {
  const app = read('App.tsx');
  assert.doesNotMatch(app, /pages\/Budgets/);
  assert.doesNotMatch(app, /element=\{<Budgets \/>\}/);
  for (const line of [
    '<Route path="/budgets" element={<LegacyRouteRedirect to="/app/spending" />} />',
    '<Route path="budgets" element={<LegacyRouteRedirect to="/app/spending" />} />',
  ]) assert.ok(app.includes(line), `missing: ${line}`);
  assert.ok(app.includes('<Navigate to={`${to}${search}`} replace />'), 'the redirect must keep the query string and replace the history entry');
});

await checkAsync('the shell opens nothing for /app/budgets any more (phone and desktop); Gastos still opens by its own route', async () => {
  for (const p of ['/app/budgets', '/app/budgets/x']) {
    assert.equal(Shell.screenForPath(p), null, `phone screen for ${p}`);
    assert.equal(Shell.moreItemForPath(p), null, `Mais item for ${p}`);
    const nav = D.desktopNav(p, 0);
    const open = nav.tabs.filter((t: { active: boolean }) => t.active).length + nav.more.filter((m: { active: boolean }) => m.active).length;
    assert.equal(open, 0, `desktop item open for ${p}`);
  }
  assert.equal(Shell.screenForPath('/app/spending'), 'spending');
  assert.equal(Shell.moreItemForPath('/app/spending')?.screen, 'spending');
});

check('no link, menu, shortcut, shell or analytics name points to the budgets route (App.tsx keeps the redirects)', () => {
  const offenders = sourceFiles(frontSrc(''))
    .map((file) => relative(frontSrc(''), file))
    .filter((file) => file !== 'App.tsx')
    .filter((file) => /\/app\/budgets\b|BUDGETS_PATH|to=["']\/budgets/.test(readFileSync(frontSrc(file), 'utf8')));
  assert.deepEqual(offenders, []);
});

check('Ctrl+K "Novo orçamento" and the onboarding step go to Gastos, where the "newBudget" handler lives', () => {
  assert.match(read('components/CommandMenu.tsx'), /navigate\('\/app\/spending'\)/);
  assert.match(read('components/OnboardingBreadcrumb.tsx'), /handleAction\('\/app\/spending', 'newBudget'\)/);
  const spending = read('pages/Spending.tsx');
  assert.match(spending, /registerHandler\('newBudget'/);
  assert.match(spending, /unregisterHandler\('newBudget'\)/);
  assert.match(spending, /triggerCommandHandler/);
});

check('Gastos has no "Todos os orçamentos" link and keeps at most four blocks', () => {
  const spending = read('pages/Spending.tsx');
  for (const gone of ['spending-all-budgets', 'spending-block-more', 'pplSpgAllBudgets', 'pplSpgBudgetsLabel']) assert.ok(!spending.includes(gone), `Spending.tsx still has ${gone}`);
  assert.deepEqual(S.spendingBlocks({ hasWatch: true, hasCut: true }), ['categories', 'watch', 'cut', 'comparison']);
  assert.deepEqual(S.spendingBlocks({ hasWatch: false, hasCut: false }), ['categories', 'comparison']);
});

// ---- o último mês em vigor -----------------------------------------------------------------------------------------

check('ceilingEndOptions: the months from the first one on, none before it; an existing end beyond the list is kept', () => {
  const opts = S.ceilingEndOptions('2026-11');
  assert.equal(opts[0], '2026-11');
  assert.equal(opts[1], '2026-12');
  assert.equal(opts[2], '2027-01', 'the year turns');
  assert.equal(opts.length, 24);
  assert.ok(!opts.includes('2026-10'));
  assert.ok(S.ceilingEndOptions('2026-11', '2031-05').includes('2031-05'), 'an end that is already saved must stay choosable');
  assert.ok(!S.ceilingEndOptions('2026-11', '2026-01').includes('2026-01'), 'an end before the start is not offered');
});

check('ceilingEndBody: sends the end only when it changed; clearing an end sends null', () => {
  assert.deepEqual(S.ceilingEndBody('2027-03', null), { endMonth: '2027-03-01' });
  assert.deepEqual(S.ceilingEndBody('2027-03', undefined), { endMonth: '2027-03-01' });
  assert.deepEqual(S.ceilingEndBody('2027-03', '2027-03'), {}, 'unchanged: nothing to send');
  assert.deepEqual(S.ceilingEndBody('', null), {}, 'no end before and now: nothing to send');
  assert.deepEqual(S.ceilingEndBody('', '2027-03'), { endMonth: null }, 'removing the end');
  assert.deepEqual(S.ceilingEndBody('2027-04', '2027-03'), { endMonth: '2027-04-01' });
});

check('endBeforeStart: an end before the month the ceiling starts is refused before anything is sent', () => {
  assert.equal(S.endBeforeStart('2026-11', '2026-12'), true);
  assert.equal(S.endBeforeStart('2026-12', '2026-12'), false, 'the same month is one month of ceiling');
  assert.equal(S.endBeforeStart('', '2026-12'), false, 'no end');
});

check('summaryRow carries the end month the server sends', () => {
  const row: { endMonth?: string | null } = { endMonth: '2027-03' };
  assert.equal(row.endMonth, '2027-03');
  assert.match(read('utils/spendingScreen.ts'), /endMonth\?: string \| null/);
});

// ---- o diálogo e a tela ----------------------------------------------------------------------------------------------

check('CeilingDialog: "Mais opções" holds the measure and the last month; deleting goes through useDeleteBudget', () => {
  const dialog = read('components/spending/CeilingDialog.tsx');
  for (const needle of ['ceiling-more', 'ceiling-measure', 'ceiling-end', 'ceiling-delete', 'useDeleteBudget', 'removalFor(']) assert.ok(dialog.includes(needle), `CeilingDialog.tsx lacks ${needle}`);
  assert.match(dialog, /aria-expanded/);
});

check('useDeleteBudget also refreshes the Início and the review (the "Para olhar" flags change when a ceiling goes)', () => {
  const hook = read('hooks/api/useBudgets.ts');
  const del = hook.slice(hook.indexOf('export function useDeleteBudget'), hook.indexOf('export function useIncomeBase'));
  assert.match(del, /queryKey: \['dashboard'\]/);
  assert.match(del, /queryKey: \['review'\]/);
});

// ---- textos -------------------------------------------------------------------------------------------------------

for (const key of ['pplCeMore', 'pplCeMeasureLegend', 'pplCeMeasureWhole', 'pplCeMeasureOwn', 'pplCeMeasureHint', 'pplCeEndLabel', 'pplCeEndNone', 'pplCeEndHint', 'pplCeErrEndBefore', 'pplCeErrEndSave', 'pplCeDelete', 'pplCeEnd', 'pplCeDeleteAsk', 'pplCeEndAsk', 'pplCeDeleteConfirm', 'pplCeEndConfirm', 'pplCeBack', 'pplCeDeleted', 'pplCeEnded', 'pplCeErrDelete']) {
  check(`the text ${key} exists in Portuguese and English with the same placeholders`, () => {
    const pt = PT[key];
    const en = EN[key];
    assert.ok(pt && en, `${key} missing (pt: ${!!pt}, en: ${!!en})`);
    const marks = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort().join(',');
    assert.equal(marks(pt), marks(en));
    assert.notEqual(pt, en);
  });
}

check('the texts of the removed link are gone from both languages', () => {
  for (const key of ['pplSpgAllBudgets', 'pplSpgBudgetsLabel']) {
    assert.equal(PT[key], undefined, `${key} still in pt-BR`);
    assert.equal(EN[key], undefined, `${key} still in en-US`);
  }
});
