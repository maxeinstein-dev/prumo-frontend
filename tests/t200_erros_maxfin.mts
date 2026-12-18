import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { check, frontSrc } from './harness.mts';

// P49 ticket 18 (erros por código): as recusas do importador da planilha MaxFin (a aba do mês em .csv, a planilha
// inteira em .xlsx, o confirmar e o realinhamento das linhas deslocadas) e da leitura do .xlsx chegam com código próprio
// e a tela mostra o texto do app, em português e em inglês. O que vai em `params` (nome da aba, célula, limites,
// quantidade de linhas, tipo e chave da categoria) aparece com as palavras do app; nome de aba é dado da pessoa e sai
// como texto, sem interpretar. O diálogo do MaxFin deixa de ter um getErrorMessage próprio. Valores inventados.
console.log('\n[erros por código] importação: MaxFin e planilha (P49 ticket 18)');

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const A: any = await import(pathToFileURL(frontSrc('utils/apiError.ts')).href);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const L: any = await import(pathToFileURL(frontSrc('utils/locale.ts')).href);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const P: any = await import(pathToFileURL(frontSrc('utils/maxfinPayload.ts')).href);
const ptBR = JSON.parse(readFileSync(frontSrc('i18n/pt-BR.json'), 'utf8'));
const enUS = JSON.parse(readFileSync(frontSrc('i18n/en-US.json'), 'utf8'));
const inPt = <R,>(fn: () => R): R => { L.setActiveLocale('pt-BR'); return fn(); };
const inEn = <R,>(fn: () => R): R => { L.setActiveLocale('en-US'); try { return fn(); } finally { L.setActiveLocale('pt-BR'); } };
const refusal = (status: number, code: string, params?: Record<string, unknown>) =>
  A.toApiError(status, { success: false, error: { code, message: 'SERVER_SENTENCE_NEVER_SHOWN', ...(params ? { params } : {}) } });

const AREA: Array<[code: string, status: number, params?: Record<string, unknown>]> = [
  ['IMPORT_FILE_MISSING', 400], ['IMPORT_FILE_EMPTY', 400],
  ['XLSX_NOT_A_WORKBOOK', 400], ['XLSX_CORRUPT', 400], ['XLSX_TOO_LARGE', 400], ['XLSX_TOO_MANY_SHEETS', 400, { max: 200 }],
  ['XLSX_CELL_TOO_LONG', 400, { sheet: 'Aba Inventada', cell: 'B3', max: 50000 }], ['XLSX_TOO_MUCH_TEXT', 400, { max: 5000000 }],
  ['MAXFIN_FILE_NOT_CSV', 400], ['MAXFIN_ACCOUNTS_MIXED_HOUSEHOLDS', 400], ['MAXFIN_NOTHING_TO_IMPORT', 400], ['MAXFIN_PREVIEW_STALE', 400],
  ['MAXFIN_NO_MONTH_TAB', 400, { sheet: 'Aba Inventada' }], ['MAXFIN_MONTH_NOT_IN_WORKBOOK', 400, { months: '2026-05' }],
  ['MAXFIN_TOO_MANY_ROWS', 400, { count: 6100, max: 6000 }], ['MAXFIN_CATEGORY_INVALID', 400, { type: 'EXPENSE' }],
  ['MAXFIN_CATEGORY_NAME_EMPTY', 400, { key: 'Chave Inventada' }], ['MAXFIN_REALIGN_TOO_MANY', 400, { max: 50 }],
];

check('cada recusa do MaxFin e da planilha tem o texto do app, em português e em inglês, nunca a frase do servidor', () => {
  for (const [code, status, params] of AREA) {
    const pt = inPt(() => refusal(status, code, params));
    assert.equal(pt.specific, true, `${code} sem texto próprio`);
    assert.ok(typeof ptBR[`err_${code}`] === 'string' && typeof enUS[`err_${code}`] === 'string', `${code} sem texto no pt-BR.json ou no en-US.json`);
    assert.doesNotMatch(pt.message, /SERVER_SENTENCE|\{|\}/, code);
    const en = inEn(() => refusal(status, code, params).message);
    assert.doesNotMatch(en, /SERVER_SENTENCE|\{|\}|[áàâãéêíóôõúç]/, `${code}: ${en}`);
  }
});

check('o dado de params aparece: nome da aba, célula, limites, quantidade de linhas e a chave da categoria', () => {
  for (const show of [inPt, inEn]) {
    assert.match(show(() => refusal(400, 'MAXFIN_NO_MONTH_TAB', { sheet: 'Aba Inventada' }).message), /"Aba Inventada"/);
    const cell = show(() => refusal(400, 'XLSX_CELL_TOO_LONG', { sheet: 'Aba Inventada', cell: 'B3', max: 50000 }).message);
    assert.match(cell, /B3/, cell);
    assert.match(cell, /"Aba Inventada"/, cell);
    assert.match(cell, /50000/, cell);
    assert.match(show(() => refusal(400, 'MAXFIN_TOO_MANY_ROWS', { count: 6100, max: 6000 }).message), /6100.*6000/);
    assert.match(show(() => refusal(400, 'XLSX_TOO_MANY_SHEETS', { max: 200 }).message), /200/);
    assert.match(show(() => refusal(400, 'MAXFIN_REALIGN_TOO_MANY', { max: 50 }).message), /50/);
    assert.match(show(() => refusal(400, 'MAXFIN_CATEGORY_NAME_EMPTY', { key: 'Chave Inventada' }).message), /"Chave Inventada"/);
  }
});

check('o tipo da categoria sai nas palavras do app (despesa/receita), nunca o valor cru', () => {
  const pt = inPt(() => refusal(400, 'MAXFIN_CATEGORY_INVALID', { type: 'INCOME' }).message);
  assert.match(pt, /receita/, pt);
  assert.doesNotMatch(pt, /INCOME/, pt);
  const en = inEn(() => refusal(400, 'MAXFIN_CATEGORY_INVALID', { type: 'EXPENSE' }).message);
  assert.match(en, /expense/, en);
  assert.doesNotMatch(en, /EXPENSE/, en);
});

check('nome de aba é dado da pessoa: sai como texto, sem interpretar marcação nem marcador', () => {
  const odd = '<b>{max}</b> & {sheet}';
  const shown = inPt(() => refusal(400, 'MAXFIN_NO_MONTH_TAB', { sheet: odd }).message);
  assert.ok(shown.includes(`"${odd}"`), shown);
});

check('confirmar a aba do mês: o motivo vem do código e mantém o aviso de importação parcial', () => {
  const message = inPt(() => P.confirmFailureMessage(A.getErrorMessage(refusal(400, 'MAXFIN_PREVIEW_STALE'), 'Padrão')));
  assert.ok(message.startsWith(ptBR.err_MAXFIN_PREVIEW_STALE), message);
  assert.ok(message.includes(ptBR.impMaxfinPartialImport), message);
});

check('o diálogo do MaxFin usa o getErrorMessage do app (sem cópia local que lê err.message)', () => {
  const src = readFileSync(frontSrc('components/ImportMaxFinDialog.tsx'), 'utf8');
  assert.doesNotMatch(src, /const getErrorMessage\s*=/, 'ImportMaxFinDialog.tsx ainda define um getErrorMessage próprio');
  assert.match(src, /import \{[^}]*getErrorMessage[^}]*\} from '\.\.\/utils\/apiError'/, 'ImportMaxFinDialog.tsx não importa o getErrorMessage do app');
});
