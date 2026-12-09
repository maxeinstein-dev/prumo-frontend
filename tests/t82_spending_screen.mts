import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { check, frontSrc } from './harness.mts';

// P27 L6 (specs/redesign-enxuto.md, section 7): the Gastos screen and the ceilings as a percentage of the income base.
// Invented values only. SPENDING_SCREEN_MODULE points to a changed copy of utils/spendingScreen.ts (bite-checks).
const modPath = process.env.SPENDING_SCREEN_MODULE || frontSrc('utils/spendingScreen.ts');
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const S: any = await import(pathToFileURL(modPath).href);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const Own: any = await import(pathToFileURL(frontSrc('utils/budgetOwnShare.ts')).href);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const Shell: any = await import(pathToFileURL(frontSrc('utils/mobileShell.ts')).href);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const Cat: any = await import(pathToFileURL(frontSrc('utils/categoryManager.ts')).href);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const Home: any = await import(pathToFileURL(frontSrc('utils/homeMobile.ts')).href);

console.log('\n[gastos] utils/spendingScreen.ts');

const money = (cents: number): string => `${cents < 0 ? '-' : ''}R$ ${(Math.abs(cents) / 100).toFixed(2).replace('.', ',')}`;
const label = (name: string): string => ({ FOOD: 'Alimentação', HEALTHCARE: 'Saúde', TRANSPORT: 'Transporte', LEISURE: 'Lazer' } as Record<string, string>)[name] ?? name;

// A row of GET /budgets/summary (reais). `monthlyLimit` and `remaining` may be null (a percentage with no income base).
const row = (o: Record<string, unknown> = {}) => ({
  budgetId: 'b-food',
  categoryName: 'FOOD',
  type: 'EXPENSE',
  monthlyLimit: 600,
  spending: 300,
  measured: 300,
  remaining: 300,
  percentage: 50,
  isOverBudget: false,
  limitForm: 'fixed',
  incomeSharePercent: null,
  month: '2026-12',
  ...o,
});
const quietHome = { elapsedPercent: 40, watch: { items: [], categories: [] as unknown[] } };

// ---- os blocos -------------------------------------------------------------------------------------------

check('spendingBlocks: categories, para olhar, onde cortar, comparativo and the budgets block (more), in this order', () => {
  assert.deepEqual(S.spendingBlocks({ hasWatch: true, hasCut: true }), ['categories', 'watch', 'cut', 'comparison', 'more']);
});

check('spendingBlocks: para olhar and onde cortar are drawn only when there is something', () => {
  assert.deepEqual(S.spendingBlocks({ hasWatch: false, hasCut: false }), ['categories', 'comparison', 'more']);
  assert.deepEqual(S.spendingBlocks({ hasWatch: true, hasCut: false }), ['categories', 'watch', 'comparison', 'more']);
  assert.deepEqual(S.spendingBlocks({ hasWatch: false, hasCut: true }), ['categories', 'cut', 'comparison', 'more']);
});

check('spendingBlocks: never more than five blocks (specs/redesign-enxuto.md, rule 1)', () => {
  assert.equal(S.SPENDING_MAX_BLOCKS, 5);
  for (const hasWatch of [true, false]) for (const hasCut of [true, false]) assert.ok(S.spendingBlocks({ hasWatch, hasCut }).length <= S.SPENDING_MAX_BLOCKS);
});

// ---- categorias contra o teto ----------------------------------------------------------------------------

check('categoryRows: a category with a ceiling shows the bar, today against the ceiling and what is left', () => {
  const [r] = S.categoryRows([row()], quietHome, label, money, 5000);
  assert.equal(r.kind, 'limited');
  assert.equal(r.name, 'Alimentação');
  assert.equal(r.limit, 'R$ 600,00');
  assert.equal(r.percent, 50);
  assert.equal(r.tone, 'ok');
  assert.equal(r.amounts, 'Hoje R$ 300,00 de R$ 600,00');
  assert.equal(r.situation, 'Restam R$ 300,00');
});

check('categoryRows: over the ceiling says by how much, in red, and the bar stops at 100', () => {
  const [r] = S.categoryRows([row({ spending: 700, measured: 700, remaining: -100, percentage: 116.67, isOverBudget: true })], quietHome, label, money, 5000);
  assert.equal(r.tone, 'over');
  assert.equal(r.percent, 100);
  assert.equal(r.situation, 'Passou R$ 100,00');
});

check('categoryRows: the situation of the Início (forecast, ahead of the month) is the same text here', () => {
  const home = {
    elapsedPercent: 6,
    watch: { items: [], categories: [{ categoryName: 'FOOD', state: 'forecast', paidCents: 10000, forecastCents: 64000, limitCents: 25000, pacePercent: null }] },
  };
  const [r] = S.categoryRows([row({ monthlyLimit: 250, spending: 100, measured: 100, remaining: 150, percentage: 40 })], home, label, money, 5000);
  const fromHome = Home.watchView({ elapsedPercent: 6, watch: home.watch }, label, money).categories[0];
  assert.equal(r.situation, fromHome.text);
  assert.equal(r.tone, 'forecast');
  assert.equal(r.situation, 'Vai passar R$ 390,00 com as previsões');
});

check('categoryRows: ahead of the month is amber with the pace text of the Início', () => {
  const home = {
    elapsedPercent: 39,
    watch: { items: [], categories: [{ categoryName: 'FOOD', state: 'ahead', paidCents: 73800, forecastCents: 73800, limitCents: 90000, pacePercent: 82 }] },
  };
  const [r] = S.categoryRows([row({ monthlyLimit: 900, spending: 738, measured: 738, remaining: 162, percentage: 82 })], home, label, money, 5000);
  assert.equal(r.tone, 'ahead');
  assert.equal(r.situation, '82% do teto com 39% do mês');
});

check('categoryRows: a percentage with no income base is "sem teto calculável", never a number and never R$ 0,00', () => {
  const [r] = S.categoryRows([row({ limitForm: 'share', incomeSharePercent: 12.5, monthlyLimit: null, remaining: null, percentage: 0, spending: 120, measured: 120 })], quietHome, label, money, null);
  assert.equal(r.kind, 'uncalculable');
  assert.equal(r.limit, null);
  assert.equal(r.amounts, null);
  assert.equal(r.percent, 0);
  assert.equal(r.situation, 'Sem teto calculável');
  assert.equal(r.formText, '12,5% da renda-base, que ainda não foi definida');
  assert.ok(!JSON.stringify(r).includes('0,00'), JSON.stringify(r));
});

check('categoryRows: a ceiling that is really zero is still shown as a ceiling (only null means "not calculable")', () => {
  const [r] = S.categoryRows([row({ monthlyLimit: 0.01, remaining: -299.99, spending: 300, isOverBudget: true })], quietHome, label, money, 5000);
  assert.equal(r.kind, 'limited');
});

check('categoryRows: income budgets are not categories against a ceiling', () => {
  assert.deepEqual(S.categoryRows([row({ type: 'INCOME' })], quietHome, label, money, 5000), []);
});

check('categoryRows: over first, then the closest to the ceiling, and the ones without a ceiling at the end', () => {
  const rows = [
    row({ budgetId: 'a', categoryName: 'LEISURE', percentage: 20, spending: 20, remaining: 80, monthlyLimit: 100 }),
    row({ budgetId: 'b', categoryName: 'HEALTHCARE', limitForm: 'share', incomeSharePercent: 5, monthlyLimit: null, remaining: null, percentage: 0 }),
    row({ budgetId: 'c', categoryName: 'TRANSPORT', percentage: 90, spending: 90, remaining: 10, monthlyLimit: 100 }),
    row({ budgetId: 'd', categoryName: 'FOOD', percentage: 130, spending: 130, remaining: -30, monthlyLimit: 100, isOverBudget: true }),
  ];
  assert.deepEqual(S.categoryRows(rows, quietHome, label, money, 5000).map((r: { key: string }) => r.key), ['d', 'c', 'a', 'b']);
});

// ---- forma do teto ---------------------------------------------------------------------------------------

check('ceilingFormText: a percentage shows the account, 12,5% of the base = the ceiling', () => {
  const [r] = S.categoryRows([row({ limitForm: 'share', incomeSharePercent: 12.5, monthlyLimit: 625, remaining: 325, spending: 300 })], quietHome, label, money, 5000);
  assert.equal(r.form, 'share');
  assert.equal(r.formText, '12,5% de R$ 5000,00 = R$ 625,00');
});

check('ceilingFormText: a whole percentage has no decimals; a fixed ceiling says it is fixed', () => {
  assert.equal(S.ceilingFormText({ limitForm: 'share', incomeSharePercent: 10, monthlyLimit: 500 }, 5000, money), '10% de R$ 5000,00 = R$ 500,00');
  assert.equal(S.ceilingFormText({ limitForm: 'fixed', incomeSharePercent: null, monthlyLimit: 600 }, 5000, money), 'Valor fixo de R$ 600,00');
});

check('ceilingFormText: a fixed ceiling does not depend on the base, even when there is none', () => {
  assert.equal(S.ceilingFormText({ limitForm: 'fixed', incomeSharePercent: null, monthlyLimit: 600 }, null, money), 'Valor fixo de R$ 600,00');
});

check('shareCeilingCents: percent of the base to the cent, half up, like the server', () => {
  assert.equal(S.shareCeilingCents(500_000, 12.5), 62_500);
  assert.equal(S.shareCeilingCents(100_020, 12.5), 12_503);
  assert.equal(S.shareCeilingCents(333_333, 3.3333), 11_111);
  assert.equal(S.shareCeilingCents(500_000, 100), 500_000);
});

// ---- diálogo do teto -------------------------------------------------------------------------------------

check('parseDecimal: pt-BR with comma, with thousands, and plain dot; garbage is null', () => {
  assert.equal(S.parseDecimal('12,5'), 12.5);
  assert.equal(S.parseDecimal('1.234,56'), 1234.56);
  assert.equal(S.parseDecimal('625'), 625);
  assert.equal(S.parseDecimal('12.5'), 12.5);
  assert.equal(S.parseDecimal(' 7 '), 7);
  for (const bad of ['', '  ', 'abc', '1,2,3', '12,5%', '--1']) assert.equal(S.parseDecimal(bad), null, bad);
});

check('ceilingRequest: exactly one of the amount and the percentage, like the server', () => {
  assert.deepEqual(S.ceilingRequest({ monthlyLimit: 600, incomeSharePercent: null }), { ok: true, body: { monthlyLimit: 600 } });
  assert.deepEqual(S.ceilingRequest({ monthlyLimit: null, incomeSharePercent: 12.5 }), { ok: true, body: { incomeSharePercent: 12.5 } });
  assert.equal(S.ceilingRequest({ monthlyLimit: 600, incomeSharePercent: 12.5 }).ok, false, 'both');
  assert.equal(S.ceilingRequest({ monthlyLimit: null, incomeSharePercent: null }).ok, false, 'none');
});

check('ceilingRequest: the amount must be above zero; the percentage above 0 and at most 100', () => {
  for (const v of [0, -5, Number.NaN]) assert.equal(S.ceilingRequest({ monthlyLimit: v, incomeSharePercent: null }).ok, false, `amount ${v}`);
  for (const v of [0, -1, 100.01, 101, Number.NaN]) assert.equal(S.ceilingRequest({ monthlyLimit: null, incomeSharePercent: v }).ok, false, `percent ${v}`);
  assert.equal(S.ceilingRequest({ monthlyLimit: null, incomeSharePercent: 100 }).ok, true);
  assert.equal(S.ceilingRequest({ monthlyLimit: null, incomeSharePercent: 0.01 }).ok, true);
  assert.match(S.ceilingRequest({ monthlyLimit: null, incomeSharePercent: 101 }).error, /100/);
});

check('ceilingFromForm: the chosen form decides which field is sent; the other one never travels', () => {
  assert.deepEqual(S.ceilingFromForm({ form: 'share', text: '12,5' }), { ok: true, body: { incomeSharePercent: 12.5 } });
  assert.deepEqual(S.ceilingFromForm({ form: 'fixed', text: '1.234,50' }), { ok: true, body: { monthlyLimit: 1234.5 } });
  assert.equal(S.ceilingFromForm({ form: 'share', text: '' }).ok, false);
  assert.equal(S.ceilingFromForm({ form: 'fixed', text: '0' }).ok, false);
  assert.equal(S.ceilingFromForm({ form: 'share', text: '150' }).ok, false);
  assert.equal(S.ceilingFromForm({ form: 'fixed', text: 'abc' }).ok, false);
});

check('ceilingPreview: a percentage shows the account and the ceiling in reais; no base asks for the base', () => {
  assert.equal(S.ceilingPreview({ form: 'share', text: '12,5' }, 5000, money), '12,5% de R$ 5000,00 = R$ 625,00');
  assert.equal(S.ceilingPreview({ form: 'share', text: '12,5' }, null, money), 'Defina a renda-base para calcular o teto em reais');
  assert.equal(S.ceilingPreview({ form: 'fixed', text: '600' }, 5000, money), 'Teto de R$ 600,00 por mês');
  assert.equal(S.ceilingPreview({ form: 'share', text: 'abc' }, 5000, money), '');
});

check('ceilingReais: the ceiling in reais of what is typed (a percentage needs the base)', () => {
  assert.equal(S.ceilingReais({ form: 'share', text: '12,5' }, 5000), 625);
  assert.equal(S.ceilingReais({ form: 'fixed', text: '600' }, null), 600);
  assert.equal(S.ceilingReais({ form: 'share', text: '12,5' }, null), null);
  assert.equal(S.ceilingReais({ form: 'share', text: 'abc' }, 5000), null);
});

check('equivalentText: switching the form carries the ceiling over, so the user does not start from zero', () => {
  assert.equal(S.equivalentText('fixed', 625, 5000), '625,00');
  assert.equal(S.equivalentText('share', 625, 5000), '12,5');
  assert.equal(S.equivalentText('share', 600, 5000), '12');
  assert.equal(S.equivalentText('share', 333, 5000), '6,66');
  assert.equal(S.equivalentText('share', 625, null), '');
  assert.equal(S.equivalentText('fixed', null, 5000), '');
});

check('ceilingNow: the dialog says which form is in force today, with the ceiling in reais', () => {
  assert.equal(S.ceilingNow({ limitForm: 'share', incomeSharePercent: 12.5, monthlyLimit: 625 }, 5000, money), 'Hoje: 12,5% de R$ 5000,00 = R$ 625,00');
  assert.equal(S.ceilingNow({ limitForm: 'fixed', incomeSharePercent: null, monthlyLimit: 600 }, 5000, money), 'Hoje: valor fixo de R$ 600,00');
  assert.equal(S.ceilingNow({ limitForm: 'share', incomeSharePercent: 12.5, monthlyLimit: null }, null, money), 'Hoje: 12,5% da renda-base, que ainda não foi definida');
  assert.equal(S.ceilingNow(null, 5000, money), 'Hoje: sem teto');
});

check('ceilingSavePlan: a budget that starts in the month is edited; one from an earlier month gets a new one from this month on', () => {
  assert.deepEqual(S.ceilingSavePlan(row({ month: '2026-12' }), '2026-12'), { kind: 'update', budgetId: 'b-food' });
  assert.deepEqual(S.ceilingSavePlan(row({ month: '2026-09' }), '2026-12'), { kind: 'create', month: '2026-12-01' });
  assert.deepEqual(S.ceilingSavePlan(null, '2026-12'), { kind: 'create', month: '2026-12-01' });
});

check('canEditCeilings: the current and the next months; a past month is only for looking at (history is not rewritten)', () => {
  assert.equal(S.canEditCeilings('2026-12', '2026-12'), true);
  assert.equal(S.canEditCeilings('2027-01', '2026-12'), true);
  assert.equal(S.canEditCeilings('2026-11', '2026-12'), false);
});

// ---- renda-base ------------------------------------------------------------------------------------------

// New format of the server (monthly automatic base) and the old one still in production (no effective/source/DELETE).
const oldBase = (o: Record<string, unknown> = {}) => ({
  month: '2026-12',
  current: { amount: 5000, since: '2026-06' },
  suggestion: { amount: 5400 },
  differs: true,
  history: [{ month: '2026-06', amount: 5000 }],
  ...o,
});
const autoBase = (o: Record<string, unknown> = {}) => ({
  month: '2026-12',
  effective: 5800,
  source: 'automatic',
  automatic: { amount: 5800, salary: 5000, benefits: [{ name: 'iFood', amount: 800, source: 'received' }] },
  manual: null,
  current: { amount: 5800, since: '2026-12' },
  suggestion: { amount: 5800 },
  differs: false,
  history: [],
  ...o,
});
const manualBase = (o: Record<string, unknown> = {}) =>
  autoBase({ effective: 6200, source: 'manual', manual: { amount: 6200 }, current: { amount: 6200, since: '2026-12' }, history: [{ month: '2026-12', amount: 6200 }], ...o });
const noBase = (o: Record<string, unknown> = {}) =>
  autoBase({ effective: null, source: null, automatic: null, manual: null, current: null, suggestion: null, ...o });

check('incomeBaseLine: "Renda-base de <mês>: R$ X" in both formats; without a base, "Sem renda-base neste mês"', () => {
  assert.equal(S.incomeBaseLine(autoBase(), '2026-12', money), 'Renda-base de dezembro de 2026: R$ 5800,00');
  assert.equal(S.incomeBaseLine(manualBase(), '2026-12', money), 'Renda-base de dezembro de 2026: R$ 6200,00');
  assert.equal(S.incomeBaseLine(oldBase(), '2026-12', money), 'Renda-base de dezembro de 2026: R$ 5000,00');
  assert.equal(S.incomeBaseLine(noBase(), '2026-12', money), 'Sem renda-base neste mês');
  assert.equal(S.incomeBaseLine(oldBase({ current: null, suggestion: null, differs: false }), '2026-12', money), 'Sem renda-base neste mês');
  assert.equal(S.incomeBaseLine(null, '2026-12', money), 'Sem renda-base neste mês');
});

check('incomeBaseAmount: effective in the new format; current in the old one; null without a base', () => {
  assert.equal(S.incomeBaseAmount(autoBase()), 5800);
  assert.equal(S.incomeBaseAmount(manualBase()), 6200);
  assert.equal(S.incomeBaseAmount(oldBase()), 5000);
  assert.equal(S.incomeBaseAmount(noBase()), null);
  assert.equal(S.incomeBaseAmount(null), null);
  assert.equal(S.incomeBaseAmount(undefined), null);
});

check('incomeBaseOrigin: "automática" or "fixada à mão neste mês"; the old format has no automatic one', () => {
  assert.equal(S.incomeBaseOrigin(autoBase()), 'automática');
  assert.equal(S.incomeBaseOrigin(manualBase()), 'fixada à mão neste mês');
  assert.equal(S.incomeBaseOrigin(noBase()), null);
  assert.equal(S.incomeBaseOrigin(oldBase()), 'definida antes');
  assert.equal(S.incomeBaseOrigin(oldBase({ current: null })), null);
  assert.equal(S.incomeBaseOrigin(null), null);
});

check('incomeBaseAccount: salary + benefits "recebido" or "previsto por dias úteis" = total', () => {
  const a = S.incomeBaseAccount(autoBase(), money);
  assert.deepEqual(a, { lines: ['Salário R$ 5000,00', 'iFood R$ 800,00 (recebido)'], total: 'R$ 5800,00' });
  const f = S.incomeBaseAccount(autoBase({ automatic: { amount: 5640, salary: 5000, benefits: [{ name: 'iFood', amount: 640, source: 'forecast' }] } }), money);
  assert.deepEqual(f, { lines: ['Salário R$ 5000,00', 'iFood R$ 640,00 (previsto por dias úteis)'], total: 'R$ 5640,00' });
  const none = S.incomeBaseAccount(autoBase({ automatic: { amount: 5000, salary: 5000, benefits: [] } }), money);
  assert.deepEqual(none, { lines: ['Salário R$ 5000,00'], total: 'R$ 5000,00' });
});

check('incomeBaseAccount: a manual month still shows the automatic account; no automatic, old format or no base: nothing', () => {
  assert.deepEqual(S.incomeBaseAccount(manualBase(), money)?.lines, ['Salário R$ 5000,00', 'iFood R$ 800,00 (recebido)']);
  assert.equal(S.incomeBaseAccount(noBase(), money), null);
  assert.equal(S.incomeBaseAccount(oldBase(), money), null);
  assert.equal(S.incomeBaseAccount(null, money), null);
});

check('incomeBaseAutomaticAmount: what "usar o automático" offers, from automatic (new) or suggestion (old)', () => {
  assert.equal(S.incomeBaseAutomaticAmount(autoBase()), 5800);
  assert.equal(S.incomeBaseAutomaticAmount(manualBase()), 5800);
  assert.equal(S.incomeBaseAutomaticAmount(noBase()), null);
  assert.equal(S.incomeBaseAutomaticAmount(oldBase()), 5400);
  assert.equal(S.incomeBaseAutomaticAmount(oldBase({ suggestion: null })), null);
});

check('canRevertIncomeBase: "Voltar ao automático" only with a hand-typed value AND the new format', () => {
  assert.equal(S.canRevertIncomeBase(manualBase()), true);
  assert.equal(S.canRevertIncomeBase(autoBase()), false);
  assert.equal(S.canRevertIncomeBase(noBase()), false);
  assert.equal(S.canRevertIncomeBase(oldBase()), false);
  assert.equal(S.canRevertIncomeBase(oldBase({ manual: null })), false);
  assert.equal(S.canRevertIncomeBase(null), false);
});

check('incomeBaseScope: a typed value holds only that month on the new server, from that month on on the old one', () => {
  // The old server (still live until the monthly base ships) saves the value for the month and the ones after it:
  // the dialog must not promise "só em dezembro" there.
  assert.equal(S.incomeBaseScope(manualBase(), '2026-12'), 'só em dezembro de 2026');
  assert.equal(S.incomeBaseScope(autoBase(), '2026-12'), 'só em dezembro de 2026');
  assert.equal(S.incomeBaseScope(noBase(), '2026-12'), 'só em dezembro de 2026');
  assert.equal(S.incomeBaseScope(oldBase(), '2026-12'), 'de dezembro de 2026 em diante');
  assert.equal(S.incomeBaseScope(null, '2026-12'), 'de dezembro de 2026 em diante');
  const dialog = readFileSync(frontSrc('components/spending/IncomeBaseDialog.tsx'), 'utf-8');
  assert.ok(dialog.includes('incomeBaseScope('), 'the dialog says the scope through incomeBaseScope');
  assert.ok(!/vale só para|só neste mês|só em \{/.test(dialog), 'no fixed "só neste mês" text left in the dialog');
});

check('"A Renda mudou" is gone: no notice function, and differs never produces text in any format', () => {
  assert.equal(S.incomeBaseNotice, undefined);
  for (const v of [oldBase(), autoBase({ differs: true }), manualBase({ differs: true })]) {
    const text = [S.incomeBaseLine(v, '2026-12', money), S.incomeBaseOrigin(v) ?? '', ...(S.incomeBaseAccount(v, money)?.lines ?? [])].join(' ');
    assert.ok(!/Renda mudou|Atualizar/.test(text), text);
  }
  const screen = readFileSync(frontSrc('pages/Spending.tsx'), 'utf-8') + readFileSync(frontSrc('components/spending/IncomeBaseDialog.tsx'), 'utf-8');
  assert.ok(!/Renda mudou|differs|incomeBaseNotice/.test(screen));
});

check('incomeBaseUpdate: typing a value sets the base of that month only', () => {
  assert.deepEqual(S.incomeBaseUpdate(5400, '2026-12', 'house-1'), { householdId: 'house-1', amount: 5400, month: '2026-12' });
  assert.deepEqual(S.incomeBaseUpdate(5400, '2026-12', null), { amount: 5400, month: '2026-12' });
});

check('incomeBaseRevertPath: DELETE with the month and the household in the query', () => {
  assert.equal(S.incomeBaseRevertPath('2026-12', 'house-1'), '/budgets/income-base?month=2026-12&householdId=house-1');
  assert.equal(S.incomeBaseRevertPath('2026-12', null), '/budgets/income-base?month=2026-12');
});

check('validateIncomeBase: above zero and up to R$ 10.000.000, like the server', () => {
  assert.deepEqual(S.validateIncomeBase('5.250,40'), { ok: true, amount: 5250.4 });
  for (const bad of ['', '0', '-3', 'abc', '10.000.000,01']) assert.equal(S.validateIncomeBase(bad).ok, false, bad);
  assert.equal(S.validateIncomeBase('10.000.000').ok, true);
});

// ---- para olhar e onde cortar ---------------------------------------------------------------------------

const sug = (kind: string, key: string, o: Record<string, unknown> = {}) => ({
  kind, key, label: `Item ${key}`, categoryName: null, monthlyCents: null, yearlyCents: null, oneOffCents: null, transactionIds: [], detail: {}, ...o,
});

check('spendingSections: duplicates and new places are para olhar; fixed and ant are onde cortar', () => {
  const s = S.spendingSections([sug('DUPLICATE', 'd'), sug('NEW', 'n'), sug('FIXED', 'f', { yearlyCents: 1200 }), sug('ANT', 'a', { yearlyCents: 600 })], new Set());
  assert.deepEqual(s.watch.map((x: { key: string }) => x.key), ['d', 'n']);
  assert.deepEqual(s.cut.map((x: { key: string }) => x.key), ['f', 'a']);
  assert.deepEqual(s.noCeiling, []);
});

check('spendingSections: a category above its normal with no ceiling is listed to "Definir teto"; one with a ceiling is judged by it', () => {
  const s = S.spendingSections(
    [sug('INCREASE', 'FOOD', { categoryName: 'FOOD' }), sug('INCREASE', 'LEISURE', { categoryName: 'LEISURE' })],
    new Set(['FOOD']),
  );
  assert.deepEqual(s.noCeiling.map((x: { key: string }) => x.key), ['LEISURE']);
});

check('spendingSections: a category whose percentage has no base still counts as having a ceiling (it is not "sem teto")', () => {
  const s = S.spendingSections([sug('INCREASE', 'FOOD', { categoryName: 'FOOD' })], S.ceilingCategories([row({ monthlyLimit: null, limitForm: 'share', incomeSharePercent: 10, remaining: null })]));
  assert.deepEqual(s.noCeiling, []);
});

check('noCeilingRows: the average and the month, with the action to define the ceiling', () => {
  const [r] = S.noCeilingRows(
    [sug('INCREASE', 'LEISURE', { categoryName: 'LEISURE', detail: { currentCents: 45000, baselineCents: 30000, baselineMonths: ['2026-09', '2026-10', '2026-11'] } })],
    label,
    money,
  );
  assert.equal(r.name, 'Lazer');
  assert.equal(r.line, 'Sem teto. R$ 450,00 no mês, média de R$ 300,00');
  assert.equal(r.categoryName, 'LEISURE');
});

check('hasCut: decisions of "Cancelei" keep the block (the confirmed savings are at its end)', () => {
  assert.equal(S.hasCut({ cut: [], decisions: [] }), false);
  assert.equal(S.hasCut({ cut: [], decisions: [{}] }), true);
  assert.equal(S.hasCut({ cut: [{}], decisions: [] }), true);
});

// ---- comparativo -----------------------------------------------------------------------------------------

check('comparisonView: expense per month, bars against the biggest, and the last month against the one before', () => {
  const v = S.comparisonView([{ month: 'Set', income: 5000, expense: 2000 }, { month: 'Out', income: 5000, expense: 3000 }, { month: 'Nov', income: 5200, expense: 2400 }], money);
  assert.deepEqual(v.rows.map((r: { month: string; expense: string; percent: number }) => [r.month, r.expense, r.percent]), [['Set', 'R$ 2000,00', 67], ['Out', 'R$ 3000,00', 100], ['Nov', 'R$ 2400,00', 80]]);
  assert.equal(v.change, 'Nov: 20% a menos que Out');
});

check('comparisonView: an empty history is not a chart of zeros', () => {
  assert.deepEqual(S.comparisonView([], money), { rows: [], change: null });
  assert.equal(S.comparisonView([{ month: 'Nov', income: 0, expense: 0 }], money).rows.length, 0);
});

// ---- destinos e casca ------------------------------------------------------------------------------------

check('destinations: Gastos on /app/spending and the old budgets list one tap away (the reports left the app, P32 L1)', () => {
  assert.equal(S.SPENDING_PATH, '/app/spending');
  assert.equal(S.REPORTS_PATH, undefined);
  assert.equal(S.BUDGETS_PATH, '/app/budgets');
});

check('the Mais opens Gastos on /app/spending; budgets belong to that item and keep their route; review and reports left', () => {
  assert.equal(Shell.MORE_ITEMS[0].screen, 'spending');
  assert.equal(Shell.MORE_ITEMS[0].path, '/app/spending');
  assert.equal(Shell.MORE_ITEMS[0].label, 'Gastos');
  for (const p of ['/app/spending', '/app/budgets', '/app/budgets/x']) {
    assert.equal(Shell.moreItemForPath(p)?.screen, 'spending', p);
    assert.equal(Shell.moreItemForPath(p)?.path, '/app/spending', p);
  }
  for (const p of ['/app/review', '/app/reports']) assert.equal(Shell.screenForPath(p), null, p);
  assert.equal(Shell.screenForPath('/app/budgets'), 'budgets');
  assert.equal(Shell.screenForPath('/app/spending'), 'spending');
});

check('Outras telas no longer lists budgets or reports', () => {
  const others = Shell.MORE_OTHER_ITEMS.map((m: { screen: string }) => m.screen);
  assert.ok(!others.includes('budgets') && !others.includes('reports') && !others.includes('review'), others.join());
});

check('Gastos uses the month selector of the header', () => {
  assert.equal(Shell.usesMonthSelector('spending'), true);
});

check('the Início sends "Para olhar" to Gastos, where the entries and the categories are explained', () => {
  const item = { kind: 'NEW', key: 'n', label: 'Lugar', cents: 100 };
  const over = { categoryName: 'FOOD', state: 'over', paidCents: 2, forecastCents: 2, limitCents: 1, pacePercent: null };
  assert.equal(Home.watchTarget({ items: [item], categories: [over] }), '/app/spending');
  assert.equal(Home.watchTarget({ items: [], categories: [over] }), '/app/spending');
});

// ---- null nunca vira zero --------------------------------------------------------------------------------

check('limitFromApi: null or missing stays null (Number(null) would be a ceiling of R$ 0,00)', () => {
  assert.equal(S.limitFromApi(null), null);
  assert.equal(S.limitFromApi(undefined), null);
  assert.equal(S.limitFromApi('abc'), null);
  assert.equal(S.limitFromApi(625), 625);
  assert.equal(S.limitFromApi('625.50'), 625.5);
  assert.equal(S.limitFromApi(0), 0);
});

check('budgetRealized: a ceiling that is not calculable has no realized numbers (no remaining of R$ 0,00)', () => {
  assert.equal(Own.budgetRealized(null, { budgetId: 'b', spending: 100 }, true), null);
});

check('limitText: a null ceiling reads "Sem teto calculável", a number reads as money', () => {
  assert.equal(S.limitText(null, money), 'Sem teto calculável');
  assert.equal(S.limitText(625, money), 'R$ 625,00');
  assert.ok(!S.limitText(null, () => 'R$ 0,00').includes('0,00'));
});

check('summaryLimit: the summary of the server keeps null in the limit and in what remains', () => {
  const r = S.summaryRowView({ budgetId: 'b', categoryName: 'FOOD', monthlyLimit: null, remaining: null, spending: 50 });
  assert.equal(r.limit, null);
  assert.equal(r.remaining, null);
});

check('TransactionsContext reads the ceiling with limitFromApi, never Number(monthlyLimit) (Number(null) is 0)', () => {
  const src = readFileSync(frontSrc('context/TransactionsContext.tsx'), 'utf-8');
  assert.ok(src.includes('limitFromApi(b.monthlyLimit)'));
  assert.ok(!src.includes('Number(b.monthlyLimit)'));
});

check('useIncomeBase is enabled for a real month key (the guard regex of the hook must accept 2026-12)', () => {
  const src = readFileSync(frontSrc('hooks/api/useBudgets.ts'), 'utf-8');
  const hook = src.slice(src.indexOf('export function useIncomeBase'));
  const line = hook.split(/\r?\n/).find((l) => l.includes('enabled:')) ?? '';
  const literal = /(\/\^.*\$\/)\.test\(params\.month\)/.exec(line);
  assert.ok(literal, 'the hook checks params.month with a regex literal');
  // eslint-disable-next-line no-eval
  const re = (0, eval)(literal![1]) as RegExp;
  for (const ok of ['2026-12', '2027-01']) assert.ok(re.test(ok), ok);
  for (const bad of ['', '2026-13', '2026-1', 'dezembro']) assert.ok(!re.test(bad), bad);
});

// ---- merge de categorias ---------------------------------------------------------------------------------

check('merge: the two new refusals of the server have a readable message, never the raw code', () => {
  const a = Cat.categoryFailureMessage({ code: 'CATEGORY_MERGE_BUDGET_UNRESOLVABLE', message: 'CATEGORY_MERGE_BUDGET_UNRESOLVABLE' });
  const b = Cat.categoryFailureMessage({ code: 'CATEGORY_MERGE_SHARE_OVER_LIMIT', message: 'CATEGORY_MERGE_SHARE_OVER_LIMIT' });
  assert.match(a, /renda-base/);
  assert.match(b, /100%/);
  assert.ok(!/CATEGORY_MERGE/.test(a + b));
});

// ---- a tela usa só as peças que o teste cobre ----------------------------------------------------------------

check('Spending.tsx draws its blocks through spendingBlocks and keeps the P26 pieces (Reduzir, Dispensar, Cancelei)', () => {
  const src = readFileSync(frontSrc('pages/Spending.tsx'), 'utf-8');
  assert.match(src, /spendingBlocks\(/);
  assert.match(src, /ReduceCategoryDialog/);
  assert.match(src, /reviewDismiss/);
  assert.match(src, /reviewCancelled/);
  assert.match(src, /pplSpgDefineCap/); // o texto "Definir teto" vem de utils/peopleTexts.ts
});

check('App.tsx has the spending route, and the old review, budgets and reports routes are still there', () => {
  const app = readFileSync(frontSrc('App.tsx'), 'utf-8');
  for (const r of ['spending', 'review', 'budgets', 'reports']) assert.match(app, new RegExp(`<Route path="${r}"`), r);
});
