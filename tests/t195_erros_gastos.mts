import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { check, frontSrc } from './harness.mts';

// P49 ticket 13 (erros por código): as recusas de Gastos (teto por categoria e por percentual da renda-base), dos grupos
// de gasto e do "essencial" da categoria em Ajustes, da Revisão de gastos ("Cancelei" e "Reduzir") e do Fluxo chegam com
// código próprio e a tela mostra o texto do app, em português e em inglês. O tipo do teto que vem em `params` sai nas
// palavras do app (errParam_type_<valor>). categoryFailureMessage deixa de traduzir código à mão: o texto vem do
// interceptor, e ficam só os casos por status (404 e 403). Valores inventados.
console.log('\n[erros por código] gastos: tetos, grupos e revisão (P49 ticket 13)');

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const A: any = await import(pathToFileURL(frontSrc('utils/apiError.ts')).href);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const L: any = await import(pathToFileURL(frontSrc('utils/locale.ts')).href);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const C: any = await import(pathToFileURL(frontSrc('utils/categoryManager.ts')).href);
const ptBR = JSON.parse(readFileSync(frontSrc('i18n/pt-BR.json'), 'utf8'));
const enUS = JSON.parse(readFileSync(frontSrc('i18n/en-US.json'), 'utf8'));
const inPt = <R,>(fn: () => R): R => { L.setActiveLocale('pt-BR'); return fn(); };
const inEn = <R,>(fn: () => R): R => { L.setActiveLocale('en-US'); try { return fn(); } finally { L.setActiveLocale('pt-BR'); } };
const refusal = (status: number, code: string, params?: Record<string, unknown>) =>
  A.toApiError(status, { success: false, error: { code, message: 'SERVER_SENTENCE_NEVER_SHOWN', ...(params ? { params } : {}) } });

const AREA: Array<[code: string, status: number, params?: Record<string, unknown>]> = [
  ['BUDGET_AMOUNT_OR_PERCENT', 400], ['BUDGET_EXISTS', 400], ['BUDGET_OWN_SHARE_ONLY_EXPENSE', 400], ['BUDGET_END_BEFORE_START', 400],
  ['CATEGORY_GROUP_NAME_RESERVED', 400], ['CATEGORY_GROUP_NAME_TAKEN', 409], ['CATEGORY_GROUP_ONLY_EXPENSE', 400],
  ['CATEGORY_ESSENTIAL_ONLY_EXPENSE', 400],
  ['REVIEW_KIND_NOT_CANCELLABLE', 400], ['REVIEW_MONTH_OUT_OF_RANGE', 400, { from: '2025-12', to: '2026-12' }],
  ['REVIEW_ESSENTIAL_NOT_CANCELLABLE', 400], ['REVIEW_NOTHING_TO_CANCEL', 400], ['REVIEW_REDUCE_ONLY_EXPENSE', 400],
  ['REVIEW_LATER_BUDGET', 400, { month: '2027-02' }], ['REVIEW_RAISE_NEEDS_CONFIRM', 400],
  ['CASH_FLOW_ACCOUNT_NOT_CASH', 400], ['CASH_FLOW_CURRENCIES_DIFFER', 400],
];

check('cada recusa da área tem o texto do app, em português e em inglês, nunca a frase do servidor', () => {
  for (const [code, status, params] of AREA) {
    const pt = inPt(() => refusal(status, code, params));
    assert.equal(pt.specific, true, `${code} sem texto próprio`);
    assert.equal(pt.message, ptBR[`err_${code}`], code);
    assert.equal(inEn(() => refusal(status, code, params).message), enUS[`err_${code}`], code);
    assert.doesNotMatch(pt.message, /SERVER_SENTENCE|\{|\}/, code);
  }
});

check('categoria de outro tipo no teto: o tipo de params sai nas palavras do app (despesa/receita, expense/income)', () => {
  const pt = inPt(() => refusal(400, 'BUDGET_CATEGORY_WRONG_TYPE', { type: 'EXPENSE' }).message);
  assert.match(pt, /despesa/, pt);
  assert.doesNotMatch(pt, /EXPENSE|\{/, pt);
  assert.match(inPt(() => refusal(400, 'BUDGET_CATEGORY_WRONG_TYPE', { type: 'INCOME' }).message), /receita/);
  const en = inEn(() => refusal(400, 'BUDGET_CATEGORY_WRONG_TYPE', { type: 'INCOME' }).message);
  assert.match(en, /income/, en);
  assert.doesNotMatch(en, /INCOME|[áàâãéêíóôõúç]/, en);
});

check('categoryFailureMessage: criar, renomear, unir e apagar categoria mostram as mesmas frases de antes (o texto do código)', () => {
  const before: Record<string, string> = {
    CATEGORY_NAME_TAKEN: 'Já existe uma categoria com esse nome (maiúsculas, acentos e espaços não contam). Escolha outro nome ou una as duas.',
    CATEGORY_IN_USE: 'Esta categoria ainda é usada em transações, recorrências ou orçamentos. Una com outra categoria para movê-los.',
    CATEGORY_MERGE_SELF: 'Escolha outra categoria: não dá para unir uma categoria com ela mesma.',
    CATEGORY_MERGE_TYPE_MISMATCH: 'Só é possível unir categorias do mesmo tipo (receita com receita, despesa com despesa).',
    CATEGORY_MERGE_TARGET_INVALID: 'Esta categoria não pode ser o destino de uma união.',
  };
  for (const [code, text] of Object.entries(before)) {
    assert.equal(inPt(() => C.categoryFailureMessage(refusal(code === 'CATEGORY_NAME_TAKEN' ? 409 : 400, code))), text, code);
  }
  assert.match(inPt(() => C.categoryFailureMessage(refusal(400, 'CATEGORY_MERGE_BUDGET_UNRESOLVABLE'))), /renda-base/);
  assert.match(inEn(() => C.categoryFailureMessage(refusal(409, 'CATEGORY_NAME_TAKEN'))), /already exists/);
  // the cases by status stay; a generic refusal gives the screen's sentence
  assert.match(inPt(() => C.categoryFailureMessage(refusal(404, 'CATEGORY_NOT_FOUND'))), /talvez já tenha sido unida/);
  assert.match(inPt(() => C.categoryFailureMessage(refusal(403, 'FORBIDDEN'))), /permissão/);
  assert.equal(inPt(() => C.categoryFailureMessage(refusal(400, 'CATEGORY_SOMETHING_NEW'), 'Padrão')), 'Padrão. (código CATEGORY_SOMETHING_NEW)');
  assert.equal(inPt(() => C.categoryFailureMessage(refusal(400, 'BAD_REQUEST'), 'Padrão')), ptBR.err_BAD_REQUEST);
});

check('categoryManager.ts não traduz código à mão: sem switch nem a regex contra código cru; os textos foram movidos', () => {
  const src = readFileSync(frontSrc('utils/categoryManager.ts'), 'utf8');
  assert.doesNotMatch(src, /switch \(e\?\.code\)/, 'o switch por código continua em categoryFailureMessage');
  assert.doesNotMatch(src, /\/\^\[A-Z_\]\+\$\//, 'a regex contra código cru continua');
  for (const key of ['pplCatFailNameTaken', 'pplCatFailInUse', 'pplCatFailMergeSelf', 'pplCatFailTypeMismatch', 'pplCatFailBudgetUnresolvable', 'pplCatFailShareOver', 'pplCatFailTargetInvalid']) {
    assert.equal(ptBR[key], undefined, `${key} ficou duplicado em pt-BR.json (o texto é o err_ do código)`);
    assert.equal(enUS[key], undefined, `${key} ficou duplicado em en-US.json`);
  }
});

check('Revisão, Cancelei, Reduzir e o "essencial" mostram o motivo por getErrorMessage com a frase da tela', () => {
  const screens: Array<[file: string, call: RegExp]> = [
    ['components/review/ReduceCategoryDialog.tsx', /getErrorMessage\(err, tx\('reviewActionError'\)\)/],
    ['components/spending/DecideDialog.tsx', /getErrorMessage\(err, tx\('reviewActionError'\)\)/],
    ['pages/Spending.tsx', /getErrorMessage\(err, tx\('reviewActionError'\)\)/],
    ['components/categories/CategoryManager.tsx', /getErrorMessage\(err, tx\('pplCmgEssentialErr'\)\)/],
  ];
  for (const [file, call] of screens) {
    const src = readFileSync(frontSrc(file), 'utf8');
    assert.match(src, call, `${file} não mostra o motivo da recusa`);
  }
});
