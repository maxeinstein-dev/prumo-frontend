import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { check, frontSrc } from './harness.mts';

// P39 L1: "Novo teto" na tela Gastos. Hoje o caminho é Mais, Gastos, Todos os orçamentos, Novo Orçamento (4 toques) e a tela
// vazia não tem botão; "Reduzir" numa categoria de média zero dava "Não foi possível salvar"; um teto abaixo do que já foi
// gasto no mês nascia estourado sem aviso. Valores inventados.

console.log('\n[gastos] P39 L1: novo teto, reduzir sem média, teto abaixo do gasto');

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const S: any = await import(pathToFileURL(frontSrc('utils/spendingScreen.ts')).href);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const R: any = await import(pathToFileURL(frontSrc('utils/review.ts')).href);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const T: any = await import(pathToFileURL(frontSrc('utils/reviewTexts.ts')).href);
const EN = JSON.parse(readFileSync(frontSrc('i18n/en-US.json'), 'utf8'));
const PT = JSON.parse(readFileSync(frontSrc('i18n/pt-BR.json'), 'utf8'));
const money = (cents: number): string => `R$ ${(cents / 100).toFixed(2).replace('.', ',')}`;

// ---- o mês seguinte ----------------------------------------------------------------------------------------

check('nextMonthKey: o mês seguinte, virando o ano', () => {
  assert.equal(S.nextMonthKey('2026-11'), '2026-12');
  assert.equal(S.nextMonthKey('2026-12'), '2027-01');
});

// ---- as categorias que o "Novo teto" oferece ------------------------------------------------------------------

check('ceilingChoices: as categorias de despesa que ainda não têm teto, mais a geral; as que já têm ficam de fora', () => {
  const merged = [
    { value: 'FOOD', display: 'Alimentação' },
    { value: 'TRANSPORT', display: 'Transporte' },
    { value: 'LEISURE', display: 'Lazer' },
  ];
  const out = S.ceilingChoices(merged, new Set(['TRANSPORT']), 'Geral');
  assert.deepEqual(out, [
    { value: 'GENERAL', label: 'Geral' },
    { value: 'FOOD', label: 'Alimentação' },
    { value: 'LEISURE', label: 'Lazer' },
  ]);
  // a geral que já tem teto também sai
  assert.deepEqual(S.ceilingChoices(merged, new Set(['GENERAL', 'FOOD', 'TRANSPORT', 'LEISURE']), 'Geral'), []);
});

// ---- o gasto do mês contra o teto novo --------------------------------------------------------------------------

check('spentInMonth: usa o medido do teto da categoria; sem teto, o gasto do resumo do mês; sem nada, null', () => {
  const rows = [{ budgetId: 'b1', categoryName: 'FOOD', measured: 420, spending: 500 }, { budgetId: 'b2', categoryName: 'LEISURE', spending: 80 }];
  const breakdown = [{ name: 'TRANSPORT', income: 0, expense: 150, total: -150 }, { name: 'SALARY', income: 5000, expense: 0, total: 5000 }];
  assert.equal(S.spentInMonth('FOOD', rows, breakdown), 420);
  assert.equal(S.spentInMonth('LEISURE', rows, breakdown), 80);
  assert.equal(S.spentInMonth('TRANSPORT', rows, breakdown), 150);
  assert.equal(S.spentInMonth('HEALTHCARE', rows, breakdown), null);
  assert.equal(S.spentInMonth('SALARY', rows, breakdown), null, 'receita não é gasto');
  assert.equal(S.spentInMonth('TRANSPORT', rows, undefined), null);
});

check('spentInMonth: um teto de parte própria sem teto na categoria compara com a parte própria do mês, não com o gasto inteiro', () => {
  const breakdown = [{ name: 'TRANSPORT', income: 0, expense: 150, ownExpense: 90, total: -150 }];
  assert.equal(S.spentInMonth('TRANSPORT', [], breakdown, 'OWN_SHARE'), 90);
  assert.equal(S.spentInMonth('TRANSPORT', [], breakdown, 'WHOLE'), 150);
  assert.equal(S.spentInMonth('TRANSPORT', [], breakdown), 150, 'sem a medida, o gasto inteiro');
  // API antiga, sem a parte própria: o gasto inteiro, nunca nada
  assert.equal(S.spentInMonth('TRANSPORT', [], [{ name: 'TRANSPORT', income: 0, expense: 150, total: -150 }], 'OWN_SHARE'), 150);
  // um teto que já existe traz o medido na medida dele
  assert.equal(S.spentInMonth('FOOD', [{ budgetId: 'b', categoryName: 'FOOD', measured: 70, spending: 100 }], breakdown, 'WHOLE'), 70);
});

check('newCeilingMeasure: o teto novo usa a medida dos outros; o que já existe mantém a sua; sem nada, WHOLE', () => {
  assert.equal(S.newCeilingMeasure(null, 'OWN_SHARE'), 'OWN_SHARE');
  assert.equal(S.newCeilingMeasure(null, undefined), 'WHOLE');
  assert.equal(S.newCeilingMeasure({ measure: 'WHOLE' }, 'OWN_SHARE'), 'WHOLE', 'editar um teto herdado não troca a medida dele');
  assert.equal(S.newCeilingMeasure({ measure: 'OWN_SHARE' }, 'WHOLE'), 'OWN_SHARE');
  assert.equal(S.newCeilingMeasure({}, 'OWN_SHARE'), 'OWN_SHARE', 'linha sem medida (API antiga): a usual');
});

check('ceilingBelowSpent: só avisa quando o teto novo é menor que o gasto do mês', () => {
  assert.equal(S.ceilingBelowSpent(600, 750), true);
  assert.equal(S.ceilingBelowSpent(750, 750), false, 'teto igual ao gasto não está abaixo');
  assert.equal(S.ceilingBelowSpent(900, 750), false);
  assert.equal(S.ceilingBelowSpent(null, 750), false, 'sem valor digitado, sem aviso');
  assert.equal(S.ceilingBelowSpent(600, null), false, 'sem gasto conhecido, sem aviso');
  assert.equal(S.ceilingBelowSpent(600, 0), false);
});

// ---- "Reduzir" numa categoria de média zero ----------------------------------------------------------------------

const zeroPreview = { categoryName: 'SHOPPING', percent: 10, baselineCents: 0, baselineMonths: [], limitCents: 0, startMonth: '2026-12', currentLimitCents: null, higherThanCurrent: false, laterBudgetMonth: null, noBaseline: true, budgetId: null };
const okPreview = { ...zeroPreview, categoryName: 'FOOD', baselineCents: 20000, baselineMonths: ['2026-08', '2026-09', '2026-10'], limitCents: 18000, noBaseline: false };
const txPt = (key: string, vars: Record<string, string | number> = {}) => String((PT as Record<string, string>)[key] ?? '').replace(/\{(\w+)\}/g, (_m, k) => String(vars[k] ?? ''));

check('reduzir sem média: a prévia explica o motivo e o botão de salvar fica travado', () => {
  assert.equal(R.reductionBlocked(zeroPreview), true);
  assert.equal(R.reductionBlocked(okPreview), false);
  const tx = (key: string, vars?: Record<string, string | number>) => `${key}|${JSON.stringify(vars ?? {})}`;
  assert.match(R.reductionSummary(zeroPreview, tx, money), /^reviewReduceNoBaseline/, 'o resumo não é o da conta de média e teto');
  assert.match(R.reductionSummary(okPreview, tx, money), /^reviewReduceSummary/);
});

check('o texto da explicação existe nos dois idiomas e fala de média', () => {
  const pt = T.reviewText(null, 'reviewReduceNoBaseline');
  assert.match(pt, /média/);
  assert.ok(EN.reviewReduceNoBaseline, 'sem a versão em inglês');
  assert.match(EN.reviewReduceNoBaseline, /average/);
  assert.notEqual(pt, EN.reviewReduceNoBaseline);
});

// ---- os textos do "Novo teto" e do aviso ---------------------------------------------------------------------------

for (const key of ['pplSpgNewCeiling', 'pplCeTitleNewPick', 'pplCeCategoryLabel', 'pplCeCategoryPlaceholder', 'pplCeNeedCategory', 'pplCeNoChoices', 'pplCeBelowSpent', 'pplCeStartNext', 'pplCeSaveNow']) {
  check(`o texto ${key} existe em português e em inglês, com os mesmos marcadores`, () => {
    const pt = (PT as Record<string, string>)[key];
    const en = (EN as Record<string, string>)[key];
    assert.ok(pt && en, `${key} falta (pt: ${!!pt}, en: ${!!en})`);
    const marks = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort().join(',');
    assert.equal(marks(pt), marks(en));
  });
}

check('o aviso de teto abaixo do gasto diz o gasto, o teto e o mês', () => {
  const text = txPt('pplCeBelowSpent', { spent: 'R$ 750,00', name: 'Alimentação', month: 'dezembro de 2026', limit: 'R$ 600,00' });
  assert.match(text, /R\$ 750,00/);
  assert.match(text, /R\$ 600,00/);
  assert.match(text, /dezembro/);
});

// ---- a tela --------------------------------------------------------------------------------------------------------

check('a tela de Gastos tem o botão "Novo teto" no bloco das categorias, também sem nenhum teto', () => {
  const page = readFileSync(frontSrc('pages/Spending.tsx'), 'utf8');
  assert.match(page, /data-testid="spending-new-ceiling"/, 'sem o botão Novo teto');
  // o botão fica no cabeçalho do bloco, fora do ramo da lista: aparece com a tela vazia
  const header = page.indexOf('id="spending-cat-title"');
  const button = page.indexOf('data-testid="spending-new-ceiling"');
  const empty = page.indexOf('data-testid="spending-categories-empty"');
  assert.ok(header >= 0 && button > header && button < empty, 'o botão não está antes do ramo do estado vazio');
});
